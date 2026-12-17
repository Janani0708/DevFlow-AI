const express = require("express");
const { getPullRequest, getPullRequestFiles, reviewPullRequest } = require("../controllers/prController");
const router = express.Router();
router.get("/", getPullRequest);
router.get("/files", getPullRequestFiles);
router.post("/review", reviewPullRequest);
module.exports = router;
