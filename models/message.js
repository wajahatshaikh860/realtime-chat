const mongoose = require("mongoose");
const messageSchema = new mongoose.Schema(
  {
    senderId: mongoose.Schema.Types.ObjectId,
    senderEmail: String,
    text: String,
  },
  { timestamps: true }
);
module.exports = mongoose.model("Message", messageSchema);
