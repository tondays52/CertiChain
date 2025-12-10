// Load environment variables
require("dotenv").config();

const express        = require("express"),
      app            = express(),
      bodyParser     = require("body-parser"),
      mongoose       = require("mongoose"),
      passport       = require("passport"),
      cookieParser   = require("cookie-parser"),
      LocalStrategy  = require("passport-local"),
      flash          = require("connect-flash"),
      User           = require("./models/user"),
      certificate    = require("./models/certificate"),
      cid            = require("./models/cid"),
      session        = require("express-session"),
      methodOverride = require("method-override"),
      router         = express.Router(),
      MongoClient    = require("mongodb").MongoClient,
      ipfsUpload     = require("./routes/ipfs");

const Moralis = require("moralis").default;

// Optional: suppress Mongoose strictQuery warning
mongoose.set('strictQuery', true);

// Routes
const indexRoutes = require("./routes/index");

// MongoDB connection
mongoose.Promise = global.Promise;
const databaseUri = process.env.MONGODB_URI;

async function connectDB() {
  try {
    await mongoose.connect(databaseUri);
    console.log("✅ Successfully connected to MongoDB Atlas");
  } catch (err) {
    console.error("❌ Database connection error:", err);
    process.exit(1);
  }
}
connectDB();

// Moralis startup
async function startMoralis() {
  try {
    await Moralis.start({
      apiKey: process.env.MORALIS_API_KEY
    });
    console.log("✅ Moralis started");
  } catch (err) {
    console.error("❌ Moralis start failed:", err);
  }
}
startMoralis();

app.set('trust proxy', 1);
app.use(bodyParser.urlencoded({ extended: true }));
app.set("view engine", "ejs");
app.use(express.static(__dirname + "/public"));
app.use(methodOverride('_method'));
app.use(cookieParser('secret'));
app.locals.moment = require('moment');

// Passport config
app.use(session({
  secret: "Hello, welcome to Doc-Verify",
  resave: false,
  saveUninitialized: false
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(flash());
app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

// Flash + user middleware
app.use(function(req, res, next){
  res.locals.currentUser = req.user;
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  next();
});

app.use("/show", indexRoutes);

// Routes
app.get("/", (req, res) => res.render("front"));
app.get("/login", (req, res) => res.render("login"));
app.post("/login", passport.authenticate("local", {
  successRedirect: "/profile",
  failureRedirect: "/login"
}));

app.get("/profile", function(req, res) {
  if (req.isAuthenticated()) {
    const user = req.user;
    if (user.usertype === 'admin') return res.redirect("/admin");

    if (user.usertype === 'recruiter') {
      certificate.distinct("srn", function(err, certificate) {
        if (err) console.log(err);
        else res.render("recruiter/index", { user, certificate });
      });
    }

    if (user.usertype === 'student') {
      certificate.find({ srn: user.srn }, function(err, certificate) {
        if (err) console.log(err);
        else res.render("profile", { user, certificate });
      });
    }
  } else {
    res.redirect("/login");
  }
});

app.get("/verify", (req, res) => {
  res.render("recruiter/verify", { user: req.user });
});

app.get("/check", function(req, res) {
  let z = req.query.dsearch.replace(/%20/g, ' ');
  cid.find({ cid: z }, function(err, id) {
    if (err) console.log(err);
    else {
      if (id[0]) {
        req.flash("success", "Document Verified");
      } else {
        req.flash("error", "Document Not Verified");
      }
      res.redirect("/verify");
    }
  });
});

app.get("/search", function(req, res) {
  let m = req.query.dsearch;
  certificate.find({ srn: { $regex: m } }, function(err, certificate) {
    if (err) console.log(err);
    else {
      if (!certificate[0]) {
        req.flash("error", "Student not found");
        res.redirect("/profile");
      } else {
        let mSet = new Set();
        certificate.forEach(cert => mSet.add(cert.srn));
        res.render("recruiter/index", { user: req.user, certificate: mSet });
      }
    }
  });
});

app.get("/user/:srn", function(req, res) {
  User.find({ srn: req.params.srn }, function(err, user1) {
    if (err) console.log(err);
    else {
      certificate.find({ srn: user1[0].srn }, function(err, certificate) {
        if (err) console.log(err);
        else res.render("profile", { user: user1[0], certificate });
      });
    }
  });
});

app.get("/admin", ipfsUpload);
app.post("/uploadProfilePicture", ipfsUpload);

app.get("/logout", function(req, res) {
  req.logout();
  req.flash("success", "See you later!");
  res.redirect("/");
});

app.get("/signup", (req, res) => res.render("signup"));

app.post("/signup", function(req, res) {
  const newUser = new User({
    username: req.body.username,
    email: req.body.email,
    usertype: req.body.usertype,
    srn: req.body.srn
  });

  User.register(newUser, req.body.password, function(err, user) {
    if (err) {
      console.log(err);
      req.flash("Error", "Some error has occurred, please try again");
      return res.render("signup");
    }
    req.flash("success", "Successfully Signed Up, Please login to continue");
    res.redirect("/login");
  });
});

function isLoggedIn(req, res, next) {
  if (req.isAuthenticated()) return next();
  res.redirect("/login");
}

app.listen(3000, () => {
  console.log("🚀 The Server Has Started on port 3000!");
});
