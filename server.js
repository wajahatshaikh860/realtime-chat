require("dotenv").config();
const express = require("express");
const session = require("express-session");
const MongoStore = require("connect-mongo");
const mongoose = require("mongoose");
const path = require("path");
const http = require("http");
const socketIO = require("socket.io");

const User = require("./models/user");
const Message = require("./models/message");

const app = express();
const server = http.createServer(app);
const io = socketIO(server);

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// SESSION
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ mongoUrl: process.env.MONGO_URI }),
  })
);

// MAKE USER AVAILABLE IN ALL VIEWS
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  next();
});

// AUTH MIDDLEWARE
function checkAuth(req, res, next) {
  if (!req.session.user) return res.redirect("/login");
  next();
}

// ROUTES

// Redirect default "/" to login
app.get("/", (req, res) => {
  res.redirect("/login");
});

app.get("/login", (req, res) => {
  if (req.session.user) return res.redirect("/chat");
  res.render("login", { title: "Login" });
});

app.post("/login", async (req, res) => {
  const { email } = req.body;
  if (!email) return res.redirect("/login");

  let user = await User.findOne({ email });
  if (!user) user = await User.create({ email });

  req.session.user = user;
  res.redirect("/chat");
});

app.get("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/login"));
});

app.get("/chat", checkAuth, async (req, res) => {
  const messages = await Message.find().sort({ createdAt: 1 });
  res.render("chat", { title: "Chat", messages });
});

// MESSAGE CRUD
app.put("/message/:id", checkAuth, async (req, res) => {
  const msg = await Message.findById(req.params.id);
  if (!msg) return res.status(404).send("Not found");
  if (msg.senderId.toString() !== req.session.user._id.toString())
    return res.status(403).send("Not allowed");

  msg.text = req.body.text;
  await msg.save();
  res.send("updated");
});

app.delete("/message/:id", checkAuth, async (req, res) => {
  const msg = await Message.findById(req.params.id);
  if (!msg) return res.status(404).send("Not found");
  if (msg.senderId.toString() !== req.session.user._id.toString())
    return res.status(403).send("Not allowed");

  await msg.deleteOne();
  res.send("deleted");
});

// SOCKET.IO
let onlineUsers = [];

io.on("connection", (socket) => {
  socket.on("join", (data) => {
    if (!onlineUsers.includes(data.email)) onlineUsers.push(data.email);
    io.emit("online-users", onlineUsers);
  });

  socket.on("typing", (email) => {
    socket.broadcast.emit("typing", email);
  });

  socket.on("chat message", async (data) => {
    const msg = await Message.create({
      senderId: data.userId || null,
      senderEmail: data.email,
      text: data.message,
    });

    // FIX: send plain object so senderEmail is available
    io.emit("chat message", msg.toObject());
  });

  socket.on("disconnect", () => {
    // Optional: remove disconnected users
  });
});

// SERVER
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB Connected");
    server.listen(process.env.PORT, () =>
      console.log(`Server running on http://localhost:${process.env.PORT}`)
    );
  })
  .catch(console.error);
