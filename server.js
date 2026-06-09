const express = require('express');
const path = require('path');
const app = express();
const PORT = 8080;

// Serve static files from the project root
app.use(express.static(path.join(__dirname, '.')));

// Serve index.html when visiting the root url
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'src', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
  console.log(`Serving files from ${__dirname}`);
});
