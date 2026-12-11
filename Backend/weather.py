import requests


def get_weather(city):
    # 1. Mencari koordinat berdasarkan nama kota
    geo_url = "https://geocoding-api.open-meteo.com/v1/search"

    geo_params = {"name": city, "count": 1, "language": "id", "format": "json"}

    geo_response = requests.get(geo_url, params=geo_params, timeout=15)
    geo_response.raise_for_status()
    geo_data = geo_response.json()

    if not geo_data.get("results"):
        return None

    location = geo_data["results"][0]

    latitude = location["latitude"]
    longitude = location["longitude"]
    city_name = location["name"]

    # 2. Mengambil data cuaca dari Open-Meteo
    weather_url = "https://api.open-meteo.com/v1/forecast"

    weather_params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": "temperature_2m,precipitation,wind_speed_10m",
        "timezone": "Asia/Jakarta",
    }

    weather_response = requests.get(weather_url, params=weather_params, timeout=15)
    weather_response.raise_for_status()
    weather_data = weather_response.json()

    current = weather_data["current"]

    rainfall = current["precipitation"]

    # 3. Mengklasifikasikan intensitas hujan
    if rainfall < 1:
        category = "Tidak Hujan / Sangat Ringan"
    elif rainfall < 5:
        category = "Hujan Ringan"
    elif rainfall < 10:
        category = "Hujan Sedang"
    elif rainfall <= 20:
        category = "Hujan Lebat"
    else:
        category = "Hujan Sangat Lebat"

    # 4. Mengembalikan hasil pengolahan data
    return {
        "city": city_name,
        "temperature": current["temperature_2m"],
        "rainfall": rainfall,
        "wind_speed": current["wind_speed_10m"],
        "category": category,
        "time": current["time"],
    }
