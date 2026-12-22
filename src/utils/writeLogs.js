const fs = require("node:fs");
const path = require("node:path");

const logsDir = path.resolve(__dirname, '../../logs');
const logFilePath = path.join(logsDir, 'app.log');

function writeLogs(message){
    const now = new Date();
    const date = now.toLocaleDateString('fr-FR');
    const time = now.toLocaleTimeString('fr-FR');
  
    const logEntry = `[${date} ${time}] ${message}\n`;

    // logs/ is not in git, so it is missing after a fresh clone
    fs.mkdirSync(logsDir, { recursive: true });
    fs.appendFileSync(logFilePath, logEntry, 'utf8');
}

module.exports = writeLogs;