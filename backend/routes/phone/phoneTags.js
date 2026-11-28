const express = require("express");
const router = express.Router();
const { PhoneTagLabel, TAG_COLORS } = require("../../Models/phone/phoneTagLabel");
const protect = require("../../middlewares/authMiddleWare");
const protectVansh = require("../../middlewares/phoneAuthMiddleware");

// GET all tag meanings → { labels: { red: "Urgent", blue: "Waiting on bill", ... } }
router.get("/", protect, protectVansh, async (req, res) => {
  try {
    const docs = await PhoneTagLabel.find({});
    const labels = {};
    docs.forEach((d) => (labels[d.color] = d.label));
    res.json({ labels });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// PUT set / change the meaning of one colour (upsert). Because deals only store
// the colour key, every deal using that colour reflects the new meaning at once.
router.put("/:color", protect, protectVansh, async (req, res) => {
  try {
    const { color } = req.params;
    if (!TAG_COLORS.includes(color)) {
      return res.status(400).json({ error: "Unknown tag colour" });
    }
    const label = String(req.body.label || "").trim().slice(0, 40);
    const doc = await PhoneTagLabel.findOneAndUpdate(
      { color },
      { $set: { label } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.json({ color: doc.color, label: doc.label });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

module.exports = router;
