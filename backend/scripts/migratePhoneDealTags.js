/**
 * migratePhoneDealTags.js
 * ─────────────────────────────────────────────────────────────────────────────
 * OPTIONAL clean-up. Deals used to hold a single `tagColor`; they now hold a
 * `tags` array. The app already reads the old field as a fallback, so nothing
 * breaks if you never run this — it just moves each legacy value into `tags`
 * and blanks `tagColor`, so every deal uses the new field.
 *
 *   node scripts/migratePhoneDealTags.js            → DRY RUN (no writes)
 *   node scripts/migratePhoneDealTags.js --apply    → persist changes
 *
 * Safe to re-run: deals that already have `tags` are left alone.
 */
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const path = require("path");

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const { PhoneDeal } = require("../Models/phone/phoneDeal");

const APPLY = process.argv.includes("--apply");

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error("❌  MONGO_URI not found in .env");
    process.exit(1);
  }
  await mongoose.connect(uri);
  console.log("✅  Connected to MongoDB");
  console.log(
    APPLY
      ? "⚠️  APPLY mode — changes WILL be written."
      : "ℹ️  DRY RUN — no changes written. Pass --apply to persist."
  );

  // Raw collection access: we want the stored values, not schema defaults.
  const col = PhoneDeal.collection;
  const legacy = await col
    .find({
      tagColor: { $nin: ["", null] },
      $or: [{ tags: { $exists: false } }, { tags: { $size: 0 } }],
    })
    .toArray();

  console.log(`🔎  ${legacy.length} deal(s) still using the old single tag.`);

  let moved = 0;
  for (const d of legacy) {
    console.log(`   • ${d.product || d._id}: "${d.tagColor}" → tags ["${d.tagColor}"]`);
    if (APPLY) {
      await col.updateOne(
        { _id: d._id },
        { $set: { tags: [d.tagColor], tagColor: "" } }
      );
    }
    moved++;
  }

  console.log("\n── Summary ──────────────────────────────────────────────");
  console.log(`Deals ${APPLY ? "migrated" : "that would be migrated"}: ${moved}`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("❌  Migration failed:", err.message);
  process.exit(1);
});
