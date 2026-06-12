import requests
import json
import os
from datetime import datetime

# 환경 변수에서 API 키 가져오기 (보안)
API_KEY = os.environ.get("FIREBASE_API_KEY", "")
PROJECT_ID = os.environ.get("FIREBASE_PROJECT_ID", "")

def get_today():
    return datetime.now().strftime("%Y-%m-%d")

def parse_firestore_value(field):
    """Firestore 필드 값을 일반 Python 값으로 변환"""
    if not field:
        return None
    
    if "stringValue" in field:
        return field["stringValue"]
    elif "integerValue" in field:
        return int(field["integerValue"])
    elif "booleanValue" in field:
        return field["booleanValue"]
    elif "timestampValue" in field:
        return field["timestampValue"]
    elif "arrayValue" in field:
        values = field["arrayValue"].get("values", [])
        return [parse_firestore_value(v) for v in values]
    elif "mapValue" in field:
        fields = field["mapValue"].get("fields", {})
        return {k: parse_firestore_value(v) for k, v in fields.items()}
    elif "nullValue" in field:
        return None
    else:
        return field

def convert_firestore_to_api_format(firestore_data):
    """Firestore REST API 응답을 원래 API 형식으로 변환"""
    if not firestore_data or "documents" not in firestore_data:
        return {
            "ERRORCODE": "ppmsX007",
            "data": [],
            "meta": {
                "total": 0,
                "requestDate": get_today(),
                "ipLimit": {"current": 0, "max": 10},
                "uuidLimit": {"current": 0, "max": 5}
            }
        }
    
    properties = []
    for doc in firestore_data["documents"]:
        fields = doc.get("fields", {})
        
        # Firestore 필드 변환
        coords = parse_firestore_value(fields.get("coords", {}))
        co_owners = parse_firestore_value(fields.get("coOwners", []))
        
        property_data = {
            "id": doc["name"].split("/")[-1],
            "name": parse_firestore_value(fields.get("name", "")),
            "ownerName": parse_firestore_value(fields.get("ownerName", "")),
            "ownerUuid": parse_firestore_value(fields.get("ownerUuid", "")),
            "coords": coords if isinstance(coords, dict) else {},
            "type": parse_firestore_value(fields.get("type", "")),
            "world": parse_firestore_value(fields.get("world", "overworld")),
            "desc": parse_firestore_value(fields.get("desc", "")),
            "currency": parse_firestore_value(fields.get("currency", "none")),
            "coOwners": co_owners if isinstance(co_owners, list) else [],
            "imageUrl": parse_firestore_value(fields.get("imageUrl", "")),
            "isReported": parse_firestore_value(fields.get("isReported", False)),
            "createdAt": parse_firestore_value(fields.get("createdAt")),
            "expireAt": parse_firestore_value(fields.get("expireAt"))
        }
        
        properties.append(property_data)
    
    return {
        "ERRORCODE": "ppmsX200",
        "data": properties,
        "meta": {
            "total": len(properties),
            "requestDate": get_today(),
            "ipLimit": {"current": 1, "max": 10},
            "uuidLimit": {"current": 1, "max": 5}
        }
    }

def fetch_firestore_rest_api(uuid=None, ip=None):
    """Firestore REST API 호출 및 변환"""
    rest_url = f"https://firestore.googleapis.com/v1/projects/{PROJECT_ID}/databases/(default)/documents/properties?key={API_KEY}"
    
    try:
        response = requests.get(rest_url)
        response.raise_for_status()
        firestore_data = response.json()
        
        # 원래 API 형식으로 변환
        api_data = convert_firestore_to_api_format(firestore_data)
        return api_data
        
    except Exception as e:
        print(f"Error fetching Firestore: {e}")
        return {
            "ERRORCODE": "ppmsX008",
            "data": [],
            "meta": {
                "total": 0,
                "requestDate": get_today(),
                "ipLimit": {"current": 0, "max": 10},
                "uuidLimit": {"current": 0, "max": 5}
            }
        }

print("=" * 60)
print("PPMS API - Firestore REST API (변환된 형식)")
print("=" * 60)

# API 호출
result = fetch_firestore_rest_api()

# 결과 출력
print("\n사유지 목록:")
print("=" * 60)
for prop in result["data"]:
    print(f"ID: {prop['id']}")
    print(f"이름: {prop['name']}")
    print(f"소유자: {prop['ownerName']} ({prop['ownerUuid']})")
    print(f"좌표: {prop['coords']}")
    print(f"타입: {prop['type']}")
    print(f"월드: {prop['world']}")
    print("-" * 40)

print("\n전체 JSON 응답:")
print("=" * 60)
print(json.dumps(result, indent=2, ensure_ascii=False))

print("\n" + "=" * 60)
print("보안 참고사항:")
print("- API 키는 환경 변수로 관리하세요")
print("- Firebase Console에서 API 키 제한을 설정하세요")
print("- Firestore 규칙에서 읽기 권한을 제한하세요")
print("=" * 60)
