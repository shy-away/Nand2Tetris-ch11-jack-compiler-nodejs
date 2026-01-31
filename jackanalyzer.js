#!/home/crapht/.nvm/versions/node/v22.21.1/bin/node
const {
  readFileSync,
  createWriteStream,
  lstatSync,
  readdirSync,
} = require("node:fs");
const path = require("node:path");

class JackTokenizer {

}

class CompilationEngine {

}

const inputPath = process.argv[2];
const isDir = lstatSync(inputPath).isDirectory();

let jackFiles = [];
let outputName = "";

if (isDir) {
  jackFiles = readdirSync(inputPath)
    .filter((e) => e.endsWith(".vm"))
    .map((f) => path.join(inputPath, f));

  if (jackFiles.length === 0)
    throw new Error("No Jack files in specified directory");
  jackFiles.forEach((e) => {
    if (e.slice(0, 1) === e.slice(0, 1).toLocaleLowerCase())
      throw new Error("All Jack files must begin with a capital letter");
  });

  outputName = path.basename(inputPath);
} else {
  if (inputPath.slice(-5) !== ".jack")
    throw new Error("Supplied file must have extension .jack");
  if (inputPath.slice(0, 1) === inputPath.slice(0, 1).toLocaleLowerCase())
    throw new Error("Supplied file must begin with a capital letter");

  jackFiles.push(inputPath);
  outputName = path.basename(inputPath, ".jack");
}

console.log(jackFiles);