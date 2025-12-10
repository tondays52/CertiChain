const express = require("express");
const path = require("path");
const multer = require("multer");
const fs = require("fs");
const axios = require("axios");
const FormData = require("form-data");

const app = express();
const router = express.Router();

const certificate = require("../models/certificate");
const cid = require("../models/cid");

// View Engine Setup (kept for compatibility)
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "ejs");

let filepath;
let filename;

// Multer storage setup
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads");
  },
  filename: function (req, file, cb) {
    cb(null, file.originalname);
    filename = file.originalname;
    filepath = path.join(__dirname, "..", "uploads", filename);
  }
});

const maxSize = 5 * 1000 * 1000;

const upload = multer({
  storage: storage,
  limits: { fileSize: maxSize },
  fileFilter: function (req, file, cb) {
    const filetypes = /pdf|docx/;
    const mimetype = filetypes.test(file.mimetype);
    const extname = filetypes.test(path.extname(file.originalname).toLowerCase());

    if (mimetype && extname) {
      return cb(null, true);
    }
    cb("Error: File upload only supports PDF or DOCX files");
  }
}).single("mypic");

// Routes
router.get("/admin", function (req, res) {
  res.render("admin");
});

router.post("/uploadProfilePicture", function (req, res) {
  const author = {
    id: req.user?._id,
    username: req.user?.username
  };

  upload(req, res, async function (err) {
    if (err) {
      return res.send(err);
    }

    try {
      const result = await uploadToPinata(filepath, filename);
      const cidHash = result.IpfsHash; // Pinata returns the CID here

      const newCertificate = {
        srn: req.body.srn,
        college: req.body.college,
        author: author,
        link: cidHash, // store CID
        description: req.body.description
      };

      await certificate.create(newCertificate);
      await cid.create({ cid: cidHash });

      req.flash("success", "File Uploaded Successfully");
      res.redirect("/admin");
    } catch (error) {
      console.error("IPFS upload failed:", error);
      req.flash("error", "IPFS upload failed");
      res.redirect("/admin");
    }
  });
});

// Pinata upload using JWT
async function uploadToPinata(filePath, fileName) {
  const jwt = process.env.PINATA_JWT;
  if (!jwt) throw new Error("PINATA_JWT is missing from .env");

  const data = new FormData();
  data.append("file", fs.createReadStream(filePath));

  // Optional metadata
  const metadata = { name: fileName };
  const pinataOptions = { cidVersion: 1 };

  data.append("pinataMetadata", JSON.stringify(metadata));
  data.append("pinataOptions", JSON.stringify(pinataOptions));

  const res = await axios.post(
    "https://api.pinata.cloud/pinning/pinFileToIPFS",
    data,
    {
      maxBodyLength: Infinity,
      headers: {
        ...data.getHeaders(),
        Authorization: `Bearer ${jwt}`,
      },
      timeout: 30000
    }
  );

  // Response shape: { IpfsHash: 'bafy...', PinSize: number, Timestamp: '...' }
  return res.data;
}

module.exports = router;
