#!/home/crapht/.nvm/versions/node/v22.21.1/bin/node
const {
  readFileSync,
  createWriteStream,
  lstatSync,
  readdirSync,
} = require("node:fs");
const path = require("node:path");

/**
 * Tokenizes Jack files. Ignores whitespace and supports single line, multi-line, and API comments.
 */
class JackTokenizer {
  /**
   * Create a new JackTokenizer.
   * @param {string} jackFile The name of the file to be read and tokenized.
   */
  constructor(jackFile) {
    let file;

    try {
      file = readFileSync(jackFile, "utf8");
    } catch (err) {
      throw err;
    }

    // strip comments
    let fileNoComments = file.replace(/(\/\/.*\n)|(\/\*[\n\w\W]*?(?:\*\/))/g, " ");

    // break into valid tokens
    let tokenizingRegex = /(\"[\w\W\s]*?\")|(class|constructor|function|method|field|static|var|int|char|boolean|void|true|false|null|this|let|do|if|else|while|return)|(\{|\}|\(|\)|\[|\]|\.|,|;|\+|-|\*|\/|\&|\||<|>|=|~)|\d+|([a-zA-Z_]+\w*)/g

    this._tokens = fileNoComments.match(tokenizingRegex);

    this.currentTokenIndex = -1;
  }

  /**
   * Does the tokenizer have more tokens it can advance to?
   * @returns Boolean indicating whether there are more tokens.
   */
  hasMoreTokens() {
    return this._tokens[this.currentTokenIndex + 1] !== undefined;
  }

  /**
   * Advance the JackTokenizer to the next command. (Doesn't check if there are more tokens; use `hasMoreTokens()`.)
   */
  advance() {
    this.currentTokenIndex++;
  }

  /**
   * Private helper method to get the current token.
   * @returns string of the current token (as parsed by the constructor).
   */
  _currentToken() {
    return this._tokens[this.currentTokenIndex];
  }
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

const tokenizer = new JackTokenizer(jackFiles[0]);

console.log(tokenizer._tokens);

console.log(tokenizer.hasMoreTokens());

tokenizer.advance();

console.log(tokenizer._currentToken());
console.log(tokenizer.hasMoreTokens());