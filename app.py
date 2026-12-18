from flask import Flask, render_template, request, jsonify
from Backend.database import get_db_connection
from psycopg2.extras import RealDictCursor
import requests

app = Flask(__name__, static_folder="Static", static_url_path="/static")


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/weather")
def weather():
    return jsonify({"error": "Fitur cuaca sedang dalam tahap pengembangan"}), 501


@app.route("/api/batas-kecamatan")
def batas_kecamatan():

    conn = get_db_connection()

    if conn is None:
        return jsonify({"error": "Koneksi database gagal"}), 500

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:

            cursor.execute("""
                SELECT
                    wilayah_id,
                    kode_kecamatan,
                    nama_kecamatan,
                    kode_kabupaten,
                    nama_kabupaten,
                    kode_provinsi,
                    nama_provinsi,
                    ST_AsGeoJSON(
                        ST_SimplifyPreserveTopology(
                            ST_Force2D(geom),
                            0.0001
                        ),
                        5
                    )::json AS geometry
                FROM batas_kecamatan;
            """)

            rows = cursor.fetchall()

        features = []

        for row in rows:
            features.append(
                {
                    "type": "Feature",
                    "geometry": row["geometry"],
                    "properties": {
                        "wilayah_id": row["wilayah_id"],
                        "kode_kecamatan": row["kode_kecamatan"],
                        "nama_kecamatan": row["nama_kecamatan"],
                        "kode_kabupaten": row["kode_kabupaten"],
                        "nama_kabupaten": row["nama_kabupaten"],
                        "kode_provinsi": row["kode_provinsi"],
                        "nama_provinsi": row["nama_provinsi"],
                    },
                }
            )

        response = jsonify({"type": "FeatureCollection", "features": features})

        response.headers["Cache-Control"] = "public, max-age=3600"

        return response

    except Exception as e:
        print(f"Error mengambil batas kecamatan: {e}")
        return jsonify({"error": "Gagal mengambil data batas kecamatan"}), 500

    finally:
        conn.close()


@app.route("/api/batas-kecamatan-area")
def batas_kecamatan_area():
    # Mengambil batas area peta dari parameter URL
    try:
        west = float(request.args.get("west"))
        south = float(request.args.get("south"))
        east = float(request.args.get("east"))
        north = float(request.args.get("north"))

        if not (
            -180 <= west <= 180
            and -90 <= south <= 90
            and -180 <= east <= 180
            and -90 <= north <= 90
            and west < east
            and south < north
        ):
            raise ValueError("Batas koordinat tidak valid.")

    except (TypeError, ValueError):
        return jsonify({
            "error": "Parameter koordinat tidak valid."
        }), 400

    conn = get_db_connection()

    if conn is None:
        return jsonify({
            "error": "Koneksi database gagal"
        }), 500

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute("""
                SELECT
                    wilayah_id,
                    kode_kecamatan,
                    nama_kecamatan,
                    kode_kabupaten,
                    nama_kabupaten,
                    kode_provinsi,
                    nama_provinsi,
                    ST_AsGeoJSON(
                        ST_SimplifyPreserveTopology(
                            ST_Force2D(geom),
                            0.0001
                        ),
                        5
                    )::json AS geometry
                FROM batas_kecamatan
                WHERE ST_Intersects(
                    geom,
                    ST_MakeEnvelope(
                        %s, %s, %s, %s, 4326
                    )
                );
            """, (west, south, east, north))

            rows = cursor.fetchall()

        features = []

        for row in rows:
            features.append({
                "type": "Feature",
                "geometry": row["geometry"],
                "properties": {
                    "wilayah_id": row["wilayah_id"],
                    "kode_kecamatan": row["kode_kecamatan"],
                    "nama_kecamatan": row["nama_kecamatan"],
                    "kode_kabupaten": row["kode_kabupaten"],
                    "nama_kabupaten": row["nama_kabupaten"],
                    "kode_provinsi": row["kode_provinsi"],
                    "nama_provinsi": row["nama_provinsi"],
                },
            })

        response = jsonify({
            "type": "FeatureCollection",
            "features": features
        })

        response.headers["Cache-Control"] = "public, max-age=600"

        return response

    except Exception as e:
        print(f"Error mengambil batas kecamatan area: {e}")

        return jsonify({
            "error": "Gagal mengambil data batas kecamatan."
        }), 500

    finally:
        conn.close()


@app.route("/api/search-wilayah")
def search_wilayah():
    keyword = request.args.get("q", "").strip()

    if len(keyword) < 2:
        return jsonify({"results": []})

    conn = get_db_connection()

    if conn is None:
        return jsonify({"error": "Koneksi database gagal"}), 500

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute(
                """
                WITH geometri_kabupaten AS (
                    SELECT
                        wk.kode_kabupaten,
                        wk.nama_kabupaten,
                        wk.nama_provinsi,
                        ST_Union(bk.geom) AS geom
                    FROM wilayah_kabupaten wk
                    JOIN batas_kecamatan bk
                        ON wk.kode_kabupaten = bk.kode_kabupaten
                    WHERE wk.nama_kabupaten ILIKE %s
                    GROUP BY
                        wk.kode_kabupaten,
                        wk.nama_kabupaten,
                        wk.nama_provinsi
                ),

                hasil_kabupaten AS (
                    SELECT
                        'kabupaten' AS tipe,
                        kode_kabupaten AS kode,
                        nama_kabupaten AS nama,
                        nama_kabupaten,
                        NULL::varchar AS nama_kecamatan,
                        ST_AsGeoJSON(geom)::json AS geometry,
                        ST_Y(ST_PointOnSurface(geom)) AS latitude,
                        ST_X(ST_PointOnSurface(geom)) AS longitude
                    FROM geometri_kabupaten
                ),

                hasil_kecamatan AS (
                    SELECT
                        'kecamatan' AS tipe,
                        bk.kode_kecamatan AS kode,
                        bk.nama_kecamatan AS nama,
                        bk.nama_kabupaten,
                        bk.nama_kecamatan,
                        ST_AsGeoJSON(bk.geom)::json AS geometry,
                        ST_Y(ST_PointOnSurface(bk.geom)) AS latitude,
                        ST_X(ST_PointOnSurface(bk.geom)) AS longitude
                    FROM batas_kecamatan bk
                    WHERE bk.nama_kecamatan ILIKE %s
                )

                SELECT * FROM hasil_kabupaten
                UNION ALL
                SELECT * FROM hasil_kecamatan
                ORDER BY tipe, nama
                LIMIT 20;
            """,
                (f"%{keyword}%", f"%{keyword}%"),
            )

            rows = cursor.fetchall()

        return jsonify({"results": rows})

    except Exception as e:
        print(f"Error pencarian wilayah: {e}")
        return jsonify({"error": "Gagal mencari wilayah"}), 500

    finally:
        conn.close()


if __name__ == "__main__":
    app.run(debug=True)
