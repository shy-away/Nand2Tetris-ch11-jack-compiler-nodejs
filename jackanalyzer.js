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
  static regexStripComments = /(\/\/.*\n)|(\/\*[\n\w\W]*?(?:\*\/))/g;
  static regexAllTokens = /(\"[\w\W\s]*?\")|(class|constructor|function|method|field|static|var|int|char|boolean|void|true|false|null|this|let|do|if|else|while|return)|(\{|\}|\(|\)|\[|\]|\.|,|;|\+|-|\*|\/|\&|\||<|>|=|~)|\d+|([a-zA-Z_]+\w*)/g
  static regexKeyword = /class|constructor|function|method|field|static|var|int|char|boolean|void|true|false|null|this|let|do|if|else|while|return/;
  static regexSymbol = /\{|\}|\(|\)|\[|\]|\.|,|;|\+|-|\*|\/|\&|\||<|>|=|~/;
  static regexIntConst = /\d/;
  static regexStringConst = /\"[\w\W\s]*?\"/;
  static regexIdentifier = /[a-zA-Z_]+\w*/;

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

    let fileNoComments = file.replace(JackTokenizer.regexStripComments, " ");

    this._tokens = fileNoComments.match(JackTokenizer.regexAllTokens);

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

  /**
   * What type of token is the tokenizer currently on?
   * @returns A string describing the token type. Possible values: `"KEYWORD"`, `"SYMBOL"`, `"IDENTIFIER"`, `"INT_CONST"`, `"STRING_CONST"`
   */
  tokenType() {
    const currentToken = this._currentToken();

    if (JackTokenizer.regexKeyword.test(currentToken)) {
      return "KEYWORD";
    } else if (JackTokenizer.regexSymbol.test(currentToken)) {
      return "SYMBOL";
    } else if (JackTokenizer.regexIdentifier.test(currentToken)) {
      return "IDENTIFIER";
    } else if (JackTokenizer.regexIntConst.test(currentToken)) {
      return "INT_CONST";
    } else if (JackTokenizer.regexStringConst.test(currentToken)) {
      return "STRING_CONST";
    } else {
      throw new Error("Unknown token type");
    }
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

while (tokenizer.hasMoreTokens()) {
  tokenizer.advance();

  console.log(tokenizer._currentToken());
  console.log(tokenizer.tokenType());
}