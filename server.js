const express = require("express");
const path = require("path");

const app = express();
const PORT = 3000;

const replicaApp = process.env.APP_NAME

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
    console.log(`Request handled by ${replicaApp}`);
});
    
app.listen(PORT, () => {
    console.log(`${replicaApp} is running at http://localhost:${PORT}`);
});