const mongoose = require("mongoose");

// Fixed palette of deal-tag colours. The *meaning* of each colour is editable
// (stored below); the colour keys themselves are fixed.
const TAG_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "teal",
  "purple",
  "pink",
  "gray",
];

// One document per colour: what that colour means to the user.
const phoneTagLabelSchema = new mongoose.Schema(
  {
    color: { type: String, required: true, unique: true, enum: TAG_COLORS },
    label: { type: String, default: "", trim: true, maxlength: 40 },
  },
  { timestamps: true }
);

const PhoneTagLabel = mongoose.model("PhoneTagLabel", phoneTagLabelSchema);
module.exports = { PhoneTagLabel, TAG_COLORS };
