import os, json, glob

stream_path = "/var/www/tradeos/data/awarded_tenders_stream.jsonl"
print("=== AUDIT SCRIPT ===")
if os.path.exists(stream_path):
    size_mb = os.path.getsize(stream_path) / (1024 * 1024)
    print(f"Stream file size: {size_mb:.2f} MB")
    ids = set()
    total_lines = 0
    with open(stream_path, "r", encoding="utf-8") as f:
        for line in f:
            total_lines += 1
            line = line.strip()
            if not line:
                continue
            try:
                data = json.loads(line)
                tid = data.get("tender_id")
                if tid:
                    ids.add(tid)
            except Exception:
                pass
    print(f"Stream lines: {total_lines}, Unique tender_ids: {len(ids)}")
else:
    print("Stream file does not exist")

print("\n--- Live Databases ---")
live_paths = glob.glob("/var/www/tradeos/**/tenders_db_*.json", recursive=True)
for p in live_paths:
    size = os.path.getsize(p) / (1024 * 1024)
    mtime = os.path.getmtime(p)
    try:
        with open(p, "r", encoding="utf-8") as f:
            data = json.load(f)
            count = len(data) if isinstance(data, (list, dict)) else 0
            print(f"{os.path.basename(p)}: {count} tenders ({size:.2f} MB), mtime={mtime}")
    except Exception as e:
        print(f"{os.path.basename(p)}: Error {e}")
