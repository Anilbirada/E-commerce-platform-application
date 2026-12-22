# Duplicate Detection Report — `e commerce.pdf`

## Summary
- **Total PDF Pages Inspected:** 324
- **Exact Byte-Identical Duplicate Images (SHA-256):** 0
- **Near-Duplicate Image Pairs (`dHash` Hamming distance <= 4):** 17 pairs
- **Duplicate SKUs Created in PostgreSQL:** 0
- **Re-Import Protection Verified:** Yes (second run of `import_pdf_catalogue.py` skipped all 324 existing SKUs with `imported: 0, skipped_duplicates: 324`)

## Analysis of Near-Duplicate Pairs & Shared Model Numbers
Per client catalogue rules, similar products representing **different stone colours, finishes, or designs** were preserved as distinct catalogue entries rather than merged.

### Visual Near-Duplicate Pairs Flagged (`dHash <= 4`)
| Pair | Category / Model | Assessment |
|---|---|---|
| P053 <-> P062 | `Mfs 93450` Bridal Set | Distinct stone colour variants (Emerald Green vs Ruby Maroon) — **Preserved** |
| P054 <-> P085 <-> P090 | `MFS 91900` CZ Necklace | Distinct stone colour variants (Emerald vs Ruby Red vs Dark Green) — **Preserved** |
| P158 <-> P161 <-> P162 <-> P169 <-> P172 | `MFS 91550` Panchaloha Haram | Distinct pendant motifs — **Preserved** |
| P179 <-> P188 | `MFS 9450` Antique Long Haram | Distinct pendant & bead drop variants — **Preserved** |
| P211 <-> P212 | `MFS 9470` AD Bangles | Distinct stone colours (Sapphire Blue vs Mint Green) — **Preserved** |
| P213 <-> P214 <-> P215 | `MFS 9150` Antique Hair Choti | Distinct stone colours (Ruby & Green vs Ruby vs Emerald) — **Preserved** |
| P249 <-> P254 | `MFS 9510` Rani Haram | Distinct bead colours (Emerald Green vs Ruby Maroon) — **Preserved** |
| P261 <-> P266 <-> P268 | `MFS 9305` Oval AD Bangles | Distinct stone colours (Multi-Colour vs Baby Pink vs Sapphire Blue) — **Preserved** |
| P310 <-> P316 | `MFS 9780` vs `MFS 9860` | Distinct model numbers & emerald drop finish — **Preserved** |

### Manual Review Pairs Flagged (Similar Angle / Same Product)
- **P043 & P044**: Same 4-roll plastic box of Orange & Rani Pink glass bangles photographed from nearly the same angle. Flagged for client confirmation.
- **P194 & P198**: Same set of 5 decorated Ammavari / Lakshmi Devi face masks photographed from slightly different angles. Flagged for client confirmation.
- **P243 & P244**: Near-identical angle of `MFS 9450` Panchaloha Necklace. Flagged for client confirmation.
