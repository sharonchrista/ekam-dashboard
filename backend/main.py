import os
import re
import numpy as np
import pandas as pd

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sklearn.preprocessing import normalize as sp_normalize
from sentence_transformers import SentenceTransformer

# ── APP SETUP ────────────────────────────────────────────────────────────────
app = FastAPI(title="Ekam Automation Inventory API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=True,
)

# ── CONFIG ───────────────────────────────────────────────────────────────────
DATA_PATH = os.path.join(os.path.dirname(__file__), "Ekam_Automation_list_07-10-2025.xlsx")
SIMILARITY_THRESHOLD = 0.60

# ── HELPERS ──────────────────────────────────────────────────────────────────
def normalize_text(x):
    if pd.isna(x):
        return ""
    s = str(x).replace("\n", " ").replace("\r", " ")
    s = re.sub(r"[^A-Za-z0-9\-\_\/\.\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s.lower()

def safe_float(x):
    try:
        if pd.isna(x):
            return np.nan
        s = str(x).replace(",", "")
        s = re.sub(r"[^\d\.\-]", "", s)
        return float(s) if s else np.nan
    except Exception:
        return np.nan

def keyword_category_rules(text):
    rules = [
        ("cpu",                    ["cpu", "central processing unit", "s7-1500", "s7-1200", "s7-300", "s7-400"]),
        ("plc",                    ["plc", "programmable logic", "compactlogix", "micrologix", "controllogix"]),
        ("digital input module",   ["digital input", "di module", "sm 321", "sm 1221"]),
        ("digital output module",  ["digital output", "do module", "sm 322", "sm 1222"]),
        ("digital module",         ["digital module", "digital i/o", "sm 323", "sm 1223"]),
        ("analog input module",    ["analog input", "ai module", "sm 331", "sm 1231"]),
        ("analog output module",   ["analog output", "ao module", "sm 332", "sm 1232"]),
        ("analog module",          ["analog module", "analog i/o", "sm 334", "sm 1234"]),
        ("communication module",   ["communication module", "profibus", "profinet", "ethernet module",
                                    "rs-485", "rs485", "modbus", "cp module"]),
        ("interface module",       ["interface module", "im module", "im 153"]),
        ("hmi",                    ["hmi", "touch panel", "ktp", "tp panel", "op panel",
                                    "operator panel", "panelview", "simatic hmi"]),
        ("inductive proximity switch", ["inductive proximity", "inductive sensor"]),
        ("photoelectric sensor",   ["photoelectric", "photo electric", "diffuse", "retro reflective"]),
        ("ultrasonic sensor",      ["ultrasonic sensor"]),
        ("colour sensor",          ["colour sensor", "color sensor"]),
        ("temperature sensor",     ["thermocouple", "rtd", "pt100", "pt1000"]),
        ("level switch",           ["level switch", "float switch", "pressure switch"]),
        ("encoder",                ["encoder", "rotary encoder", "incremental encoder"]),
        ("sensor accessories",     ["sensor cable", "sensor connector", "sensor bracket"]),
        ("power supply unit",      ["power supply", "psu", "smps", "sitop", "logo power"]),
        ("servo motor",            ["servo motor", "servo drive", "ac servo"]),
        ("vfd",                    ["vfd", "variable frequency", "frequency drive",
                                    "frenic", "micromaster", "sinamics", "altivar"]),
        ("rack",                   ["rack ", "base board", "base unit", "mounting rack"]),
        ("communication cables and connectors", ["profibus cable", "ethernet cable", "communication cable"]),
        ("cables",                 ["cable ", "wire ", "flex cable"]),
        ("connectors",             ["connector", "fcn connector", "d-sub"]),
        ("input/output module",    ["i/o module", "io module", "input/output"]),
        ("input module",           ["input module"]),
        ("output module",          ["output module"]),
        ("contact expansion module", ["expansion module", "contact expansion"]),
        ("controllers",            ["motion controller", "axis controller", "position controller"]),
        ("scalance components",    ["scalance", "managed switch", "network switch"]),
        ("pneumatics",             ["pneumatic", "solenoid valve", "cylinder", "actuator"]),
        ("switchgear",             ["mcb", "mccb", "contactor", "relay ", "overload relay",
                                    "circuit breaker"]),
        ("panels & enclosures",    ["enclosure", "cabinet", "junction box", "control panel"]),
        ("power module",           ["power module", "pm module", "ps module"]),
        ("redundancy module",      ["redundancy", "redundant"]),
        ("terminal base",          ["terminal base", "terminal block"]),
        ("logix",                  ["logix", "1756-", "1769-", "1734-"]),
    ]
    t = text.lower()
    for name, kws in rules:
        if any(kw in t for kw in kws):
            return name
    return None


# ── LOAD & TRAIN ON STARTUP ───────────────────────────────────────────────────
def load_and_train():
    # 1. Read Excel
    raw0 = pd.read_excel(DATA_PATH, header=None, dtype=str)

    def guess_header_row(df, must_have=("Name", "Price", "Quantity")):
        must = [m.lower() for m in must_have]
        for ridx in range(min(50, len(df))):
            row_vals = [str(v).strip() if pd.notna(v) else "" for v in df.iloc[ridx].tolist()]
            low = [v.lower() for v in row_vals]
            if all(any(m in v for v in low) for m in must):
                return ridx
        return 0

    hdr_row = guess_header_row(raw0)
    raw = pd.read_excel(DATA_PATH, header=hdr_row)
    raw = raw.loc[:, ~raw.columns.astype(str).str.contains(r"^Unnamed", na=False)]
    raw.columns = [str(c).strip() for c in raw.columns]

    rename_map = {
        "Sr.No.": "sr_no", "Id": "id", "Categories": "category",
        "Name": "name", "Brand": "brand", "Part code": "part_code",
        "Price": "price", "Quantity": "quantity", "Packaging": "packaging",
        "Warranty period": "warranty_period",
    }
    df = raw.rename(columns={k: v for k, v in rename_map.items() if k in raw.columns})
    keep = [c for c in ["category", "name", "brand", "part_code", "price",
                         "quantity", "packaging", "warranty_period"] if c in df.columns]
    df = df[keep].copy()

    for num_col in ["price", "quantity"]:
        if num_col in df.columns:
            df[num_col] = df[num_col].apply(safe_float)

    # Store original categories before normalizing
    original_categories = (
        df["category"].dropna().unique().tolist() if "category" in df.columns else []
    )

    for txt_col in ["category", "name", "brand", "part_code", "packaging", "warranty_period"]:
        if txt_col in df.columns:
            df[txt_col] = df[txt_col].apply(normalize_text)

    df["total_value"] = df["price"] * df["quantity"]

    # 2. Load sentence-transformer model
    print("Loading sentence-transformer model (all-MiniLM-L6-v2)...")
    embedder = SentenceTransformer("all-MiniLM-L6-v2")

    # 3. Build category prototypes from original category names
    # Each unique category gets an embedding — used for nearest-neighbour search
    unique_cats = [c for c in original_categories if c and c.lower() not in ["nan", ""]]
    print(f"Building embeddings for {len(unique_cats)} categories and {len(df)} items...")

    cat_embeddings = embedder.encode(unique_cats, normalize_embeddings=True, show_progress_bar=False)

    # 4. Embed all part names
    part_texts = (
        df["name"].fillna("") + " " +
        df.get("category", pd.Series([""] * len(df))).fillna("") + " " +
        df.get("brand", pd.Series([""] * len(df))).fillna("")
    ).tolist()
    part_embeddings = embedder.encode(part_texts, normalize_embeddings=True,
                                       show_progress_bar=True, batch_size=64)

    # 5. For each part: find nearest category by cosine similarity
    sim_matrix   = part_embeddings @ cat_embeddings.T   # (485, n_cats)
    best_idx     = np.argmax(sim_matrix, axis=1)
    best_scores  = np.max(sim_matrix, axis=1)

    # 6. 3-layer classification
    predicted_categories = []
    confidence_scores    = []

    for i, row in df.iterrows():
        name_text = str(row.get("name", ""))
        orig_cat  = str(row.get("category", ""))

        # Layer 1: Original category from data (if meaningful)
        if orig_cat and orig_cat not in ["nan", "", "plc"]:
            predicted_categories.append(orig_cat)
            confidence_scores.append(1.0)
            continue

        # Layer 2: Keyword match
        kw = keyword_category_rules(name_text)
        if kw:
            predicted_categories.append(kw)
            confidence_scores.append(0.92)
            continue

        # Layer 3: Semantic embedding nearest-neighbour
        score = float(best_scores[i])
        if score >= SIMILARITY_THRESHOLD:
            predicted_categories.append(unique_cats[best_idx[i]])
            confidence_scores.append(round(score, 3))
        else:
            # Low confidence — use best guess but flag it
            predicted_categories.append(unique_cats[best_idx[i]])
            confidence_scores.append(round(score, 3))

    # 7. Pareto A/B/C
    d = df[["total_value"]].copy().fillna(0)
    d_sorted = d.sort_values("total_value", ascending=False).reset_index()
    total = d_sorted["total_value"].sum()
    d_sorted["cum_share"] = d_sorted["total_value"].cumsum() / (total if total else 1.0)
    d_sorted["pareto_class"] = np.where(d_sorted["cum_share"] <= 0.8, "A",
                                np.where(d_sorted["cum_share"] <= 0.95, "B", "C"))
    pareto = d_sorted.set_index("index")["pareto_class"].reindex(df.index)

    out = pd.DataFrame({
        "part_name":          df["name"] if "name" in df.columns else pd.Series(range(len(df))).astype(str),
        "predicted_category": predicted_categories,
        "confidence":         confidence_scores,
        "brand":              df["brand"] if "brand" in df.columns else "",
        "part_code":          df["part_code"] if "part_code" in df.columns else "",
        "price":              df["price"],
        "quantity":           df["quantity"],
        "total_value":        df["total_value"],
        "pareto_class":       pareto.values,
    })
    for extra in ["category", "packaging", "warranty_period"]:
        if extra in df.columns:
            out[extra] = df[extra]

    return out, embedder, cat_embeddings, unique_cats

# ── GLOBAL STATE ──────────────────────────────────────────────────────────────
print("Loading data and training model...")
inventory_df, embedder_model, cat_embeddings_global, unique_cats_global = load_and_train()
print(f"Done. {len(inventory_df)} items loaded.")
print(f"Unique predicted categories: {inventory_df['predicted_category'].nunique()}")
high = (inventory_df['confidence'] >= 0.6).sum()
print(f"High confidence (>=0.6): {high} / {len(inventory_df)} ({100*high//len(inventory_df)}%)")

# ── REQUEST MODELS ────────────────────────────────────────────────────────────
class ClassifyRequest(BaseModel):
    part_name: str
    brand: str = ""
    part_code: str = ""

# ── ENDPOINTS ─────────────────────────────────────────────────────────────────
@app.get("/")
def root():
    return {"message": "Ekam Automation Inventory API is running"}

@app.get("/inventory")
def get_inventory():
    df = inventory_df.copy()
    df = df.replace({np.nan: None})
    return {"total": len(df), "items": df.to_dict(orient="records")}

@app.get("/summary")
def get_summary():
    df = inventory_df.copy()
    total_value = float(df["total_value"].sum())
    avg_price   = float(df["price"].mean())

    cat_stats = (
        df.groupby("category")
        .agg(item_count=("part_name", "count"),
             total_value=("total_value", "sum"),
             avg_price=("price", "mean"),
             total_qty=("quantity", "sum"))
        .reset_index()
        .sort_values("total_value", ascending=False)
        .replace({np.nan: None})
        .to_dict(orient="records")
    )

    brand_stats = (
        df.groupby("brand")
        .agg(item_count=("part_name", "count"),
             total_value=("total_value", "sum"),
             avg_price=("price", "mean"),
             avg_qty=("quantity", "mean"))
        .reset_index()
        .sort_values("total_value", ascending=False)
        .replace({np.nan: None})
        .to_dict(orient="records")
    )

    pareto_counts = df["pareto_class"].value_counts().to_dict()
    pareto_values = df.groupby("pareto_class")["total_value"].sum().to_dict()

    bins   = [0, 5000, 20000, 50000, 200000, float("inf")]
    labels_list = ["<5K", "5K-20K", "20K-50K", "50K-200K", ">200K"]
    df["price_bin"] = pd.cut(df["price"], bins=bins, labels=labels_list)
    price_dist = df["price_bin"].value_counts().sort_index().to_dict()

    conf = df["confidence"]
    confidence_stats = {
        "avg":       round(float(conf.mean()), 3),
        "above_60":  int((conf >= 0.6).sum()),
        "above_35":  int((conf >= 0.35).sum()),
        "below_35":  int((conf < 0.35).sum()),
    }

    return {
        "total_items":       len(df),
        "total_value":       total_value,
        "avg_price":         avg_price,
        "total_categories":  df["category"].nunique(),
        "total_brands":      df["brand"].nunique(),
        "category_stats":    cat_stats,
        "brand_stats":       brand_stats,
        "pareto_counts":     pareto_counts,
        "pareto_values":     {k: float(v) for k, v in pareto_values.items()},
        "price_dist":        {str(k): int(v) for k, v in price_dist.items()},
        "confidence_stats":  confidence_stats,
    }

@app.get("/pareto")
def get_pareto():
    df = inventory_df.copy()
    df = df.replace({np.nan: None})
    top_items = (
        df.sort_values("total_value", ascending=False)
        .head(50)
        .to_dict(orient="records")
    )
    class_summary = (
        df.groupby("pareto_class")
        .agg(item_count=("part_name", "count"),
             total_value=("total_value", "sum"))
        .reset_index()
        .replace({np.nan: None})
        .to_dict(orient="records")
    )
    return {"class_summary": class_summary, "top_50_items": top_items}

@app.post("/classify")
def classify_item(req: ClassifyRequest):
    if not req.part_name.strip():
        raise HTTPException(status_code=400, detail="part_name cannot be empty")

    text = normalize_text(f"{req.part_name} {req.brand} {req.part_code}")

    # Layer 1: Keyword match
    kw = keyword_category_rules(text)
    if kw:
        df = inventory_df.copy()
        similar = df[df["predicted_category"] == kw].replace({np.nan: None})
        similar_items = similar.sort_values("confidence", ascending=False).head(5).to_dict(orient="records")
        return {
            "part_name":     req.part_name,
            "category":      kw,
            "confidence":    0.92,
            "method":        "keyword_match",
            "similar_items": similar_items,
        }

    # Layer 2: Semantic embedding
    vec = embedder_model.encode([text], normalize_embeddings=True)
    scores = (vec @ cat_embeddings_global.T)[0]
    best_i = int(np.argmax(scores))
    score  = float(scores[best_i])
    category = unique_cats_global[best_i]

    df = inventory_df.copy()
    similar = df[df["predicted_category"] == category].replace({np.nan: None})
    similar_items = similar.sort_values("confidence", ascending=False).head(5).to_dict(orient="records")

    method = "semantic_embedding" if score >= SIMILARITY_THRESHOLD else "low_confidence_review_recommended"

    return {
        "part_name":     req.part_name,
        "category":      category,
        "confidence":    round(score, 3),
        "method":        method,
        "similar_items": similar_items,
    }

@app.get("/low-confidence")
def get_low_confidence(threshold: float = 0.35):
    df = inventory_df.copy()
    low = df[df["confidence"] < threshold].copy()
    low = low.replace({np.nan: None})
    summary = (
        low.groupby("predicted_category")
        .agg(items=("part_name", "count"),
             avg_confidence=("confidence", "mean"),
             total_stock_value=("total_value", "sum"))
        .reset_index()
        .sort_values("items", ascending=False)
        .replace({np.nan: None})
        .to_dict(orient="records")
    )
    return {
        "threshold":     threshold,
        "total_flagged": len(low),
        "summary":       summary,
        "items":         low.to_dict(orient="records"),
    }

@app.get("/model-stats")
def get_model_stats():
    df = inventory_df.copy()
    conf = df["confidence"]
    return {
        "total_items":        len(df),
        "unique_categories":  int(df["predicted_category"].nunique()),
        "avg_confidence":     round(float(conf.mean()), 3),
        "median_confidence":  round(float(conf.median()), 3),
        "high_conf_count":    int((conf >= 0.6).sum()),
        "mid_conf_count":     int(((conf >= 0.35) & (conf < 0.6)).sum()),
        "low_conf_count":     int((conf < 0.35).sum()),
        "high_conf_pct":      round(float((conf >= 0.6).mean() * 100), 1),
        "category_breakdown": df["predicted_category"].value_counts().to_dict(),
    }