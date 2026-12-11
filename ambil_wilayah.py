import csv
import json
from pathlib import Path

# =====================================
# 1. PENGATURAN FOLDER
# =====================================

FOLDER = Path("data_wilayah")


# =====================================
# 2. FUNGSI MEMBACA CSV
# =====================================


def baca_csv(nama_file):

    with open(FOLDER / nama_file, "r", encoding="utf-8-sig", newline="") as file:

        contoh = file.read(4096)
        file.seek(0)

        try:
            format_csv = csv.Sniffer().sniff(contoh, delimiters=",;")
            pembaca = csv.DictReader(file, dialect=format_csv)
        except csv.Error:
            pembaca = csv.DictReader(file, delimiter=",")

        # Membersihkan nama kolom
        pembaca.fieldnames = [kolom.strip().lower() for kolom in pembaca.fieldnames]

        print(f"\nFile: {nama_file}")
        print("Kolom:", pembaca.fieldnames)

        return list(pembaca)


# =====================================
# 3. FUNGSI KONVERSI KOORDINAT
# =====================================


def angka(nilai):

    if nilai is None or str(nilai).strip() == "":
        raise ValueError("Koordinat kosong ditemukan.")

    return float(str(nilai).strip().replace(",", "."))


# =====================================
# 4. MEMBACA DATA KABUPATEN/KOTA
# =====================================

data_kabupaten = baca_csv("kabupaten.csv")

hasil = []

for baris in data_kabupaten:

    nama = baris["WADMKK"].strip()

    if not nama:
        continue

    hasil.append(
        {
            "nama": nama,
            "jenis": "Kabupaten/Kota",
            "kabupaten_kota": nama,
            "latitude": angka(baris["ycoord"]),
            "longitude": angka(baris["xcoord"]),
        }
    )


# =====================================
# 5. MEMBACA DATA KECAMATAN
# =====================================

data_kecamatan = baca_csv("kecamatan.csv")

for baris in data_kecamatan:

    nama = baris["WADMKC"].strip()
    induk = baris["WADMKK"].strip()

    if not nama or not induk:
        continue

    hasil.append(
        {
            "nama": nama,
            "jenis": "Kecamatan",
            "kabupaten_kota": induk,
            "latitude": angka(baris["ycoord"]),
            "longitude": angka(baris["xcoord"]),
        }
    )


# =====================================
# 6. MENYIMPAN FILE JSON
# =====================================

output = Path("wilayah_jabar.json")

with open(output, "w", encoding="utf-8") as file:

    json.dump(hasil, file, ensure_ascii=False, indent=2)


# =====================================
# 7. MENAMPILKAN HASIL
# =====================================

print("\n================================")
print("PEMBUATAN JSON BERHASIL")
print("================================")

print("Kabupaten/Kota :", len(data_kabupaten))
print("Kecamatan      :", len(data_kecamatan))
print("Total data     :", len(hasil))
print("Output         :", output.resolve())
