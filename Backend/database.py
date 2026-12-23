import os
import psycopg2
from dotenv import load_dotenv

load_dotenv(override=True)


def get_db_connection():
    try:
        connection = psycopg2.connect(
            host=os.getenv("DB_HOST"),
            port=os.getenv("DB_PORT"),
            database=os.getenv("DB_NAME"),
            user=os.getenv("DB_USER"),
            password=os.getenv("DB_PASSWORD"),
            sslmode="require",
            connect_timeout=10,
        )

        return connection

    except psycopg2.Error as e:
        print(f"Koneksi database gagal: {e}")
        return None
