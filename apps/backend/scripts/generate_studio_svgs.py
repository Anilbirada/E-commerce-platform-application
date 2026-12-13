from pathlib import Path

OUT_DIR = Path(r"e:\E commerce application beng\apps\web\public\images\studio")
OUT_DIR.mkdir(parents=True, exist_ok=True)

THEMES = {
    "bangles": ("#EC4899", "#F43F5E", "Fashion & Bangles", "M200 110a55 55 0 1 0 0 110 55 55 0 1 0 0-110zm0 18a37 37 0 1 1 0 74 37 37 0 1 1 0-74z"),
    "beauty": ("#D946EF", "#EC4899", "Beauty & Care", "M180 95h40v95a20 20 0 0 1-40 0V95zm6-25h28v22h-28V70z"),
    "hygiene": ("#06B6D4", "#2563EB", "Home & Hygiene", "M172 95h56v110a14 14 0 0 1-14 14h-28a14 14 0 0 1-14-14V95zm14-25h28v22h-28V70z"),
    "pooja": ("#F59E0B", "#EA580C", "Pooja & Devotional", "M200 85c18 28 24 44 0 64-24-20-18-36 0-64zm-55 82h110c-8 28-30 44-55 44s-47-16-55-44z"),
    "groceries": ("#16A34A", "#10B981", "Groceries & Snacks", "M145 110h110l-12 95H157l-12-95zm25-24h60v20h-60V86z"),
    "stationery": ("#2563EB", "#4F46E5", "Stationery & Pens", "M225 75l22 22-82 82-28 6 6-28 82-82z"),
    "paper": ("#4F46E5", "#2563EB", "Books & Office", "M145 80h110v130H145V80zm22 26h66v10h-66v-10zm0 26h66v10h-66v-10zm0 26h46v10h-46v-10z"),
    "arts": ("#7C3AED", "#EC4899", "Arts & Crafts", "M200 82a68 68 0 1 0 38 124c10-7 8-22-4-26-14-5-16-20-6-28 22-18 14-70-28-70z"),
    "printing": ("#0284C7", "#2563EB", "Printing & Xerox", "M150 115h100v60H150v-60zm20-30h60v25h-60V85zm0 75h60v42h-60v-42z"),
    "custom": ("#EC4899", "#7C3AED", "Custom Gifts", "M150 120h100v85H150v-85zm-10-25h120v22H140V95zm52-20h16v130h-16V75z"),
    "tailoring": ("#0D9488", "#059669", "Tailoring & Sewing", "M160 85h80v120h-80V85zm22 24h36v72h-36v-72z"),
    "mobile": ("#2563EB", "#06B6D4", "Electronics & Mobile", "M162 72h76a14 14 0 0 1 14 14v118a14 14 0 0 1-14 14h-76a14 14 0 0 1-14-14V86a14 14 0 0 1 14-14zm26 122h24v8h-24v-8z"),
    "household": ("#0D9488", "#F59E0B", "Household & Utility", "M200 78a46 46 0 0 1 28 82v24h-56v-24a46 46 0 0 1 28-82zm-20 114h40v14h-40v-14z"),
    "toys": ("#F97316", "#EC4899", "Toys & Games", "M150 105h100v95H150v-95zm15-20h25v16h-25V85zm45 0h25v16h-25V85z"),
    "giftwrap": ("#EC4899", "#F59E0B", "Celebrations & Gifts", "M155 115h90v90h-90v-90zm45-35c18-18 36 0 18 18h-18V80zm0 0c-18-18-36 0-18 18h18V80z"),
    "festival": ("#EA580C", "#FBBF24", "Festival & Traditional", "M200 72l16 38 41 4-31 27 9 40-35-21-35 21 9-40-31-27 41-4 16-38z"),
}

SVG_TMPL = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{c1}" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="{c2}" stop-opacity="0.20"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{c1}"/>
      <stop offset="100%" stop-color="{c2}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="300" rx="24" fill="#FFFFFF"/>
  <rect width="400" height="300" rx="24" fill="url(#bg)"/>
  <circle cx="200" cy="145" r="90" fill="#FFFFFF" opacity="0.92"/>
  <path d="{path}" fill="url(#accent)"/>
</svg>
"""

for key, (c1, c2, _label, path) in THEMES.items():
    (OUT_DIR / f"{key}.svg").write_text(SVG_TMPL.format(c1=c1, c2=c2, path=path), encoding="utf-8")

print(f"Generated {len(THEMES)} studio SVG assets in {OUT_DIR}")
