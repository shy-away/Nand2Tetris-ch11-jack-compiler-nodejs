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
  static regexAllTokens =
    /(\"[\w\W\s]*?\")|(class|constructor|function|method|field|static|var|int|char|boolean|void|true|false|null|this|let|do|if|else|while|return)|(\{|\}|\(|\)|\[|\]|\.|,|;|\+|-|\*|\/|\&|\||<|>|=|~)|\d+|([a-zA-Z_]+\w*)/g;
  static regexKeyword =
    /class|constructor|function|method|field|static|var|int|char|boolean|void|true|false|null|this|let|do|if|else|while|return/;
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

  /**
   * Get the current keyword. Should only be used when tokenType() is KEYWORD.
   * @returns The current keyword, as an all-uppercase string constant.
   */
  keyWord() {
    return this._currentToken().toLocaleUpperCase();
  }

  /**
   * Get the current symbol. Should only be used when tokenType() is SYMBOL.
   * @returns The symbol that is the current token.
   */
  symbol() {
    return this._currentToken();
  }

  /**
   * Get the current identifier. Should only be used when tokenType() is IDENTIFIER.
   * @returns The identifier that is the current token.
   */
  identifier() {
    return this._currentToken();
  }

  /**
   * Get the current integer. (Validates 0 <= int <= 32767.) Should only be used when tokenType() is INT_CONST.
   * @returns The integer that is the current token, as a number.
   */
  intVal() {
    const intToken = parseInt(this._currentToken());

    if (intToken > 32767 || intToken < 0) {
      throw new Error("Integer outside of range 0..32767");
    }

    return intToken;
  }

  /**
   * Get the current string. Should only be used when tokenType() is STRING_CONST.
   * @returns The string that is the current token, without double quotes or newlines.
   */
  stringVal() {
    return this._currentToken().slice(1, -1).replace(/\n/g, "");
  }
}

/**
 * Compile tokenized input.
 */
class CompilationEngine {
  /**
   * Creates a new compilation engine with the given input and output.
   * @param {string} input The name of the file to be compiled
   * @param {string} output The name of the output file
   */
  constructor(input, output) {}

  /**
   * Compiles a complete class.
   */
  compileClass() {}

  /**
   * Compiles a static variable declaration, or a field declaration.
   */
  compileClassVarDec() {}

  /**
   * Compiles a complete method, function, or constructor.
   */
  compileSubroutine() {}

  /**
   * Compiles a (possibly empty) parameter list. Does not handle the enclosing parentheses tokens `(` and `)`.
   */
  compileParameterList() {}

  /**
   * Compiles a subroutine's body.
   */
  compileSubroutineBody() {}

  /**
   * Compiles a `var` declaration.
   */
  compileVarDec() {}

  /**
   * Compiles a sequence of statements. Does not handle the enclosing curly brace tokens `{` and `}`.
   */
  compileStatements() {}

  /**
   * Compiles a `let` statement.
   */
  compileLet() {}

  /**
   * Compiles an `if` statement, possibly with a trailing `else` clause.
   */
  compileIf() {}

  /**
   * Compiles a `while` statement.
   */
  compileWhile() {}

  /**
   * Compiles a `do` statement.
   */
  compileDo() {}

  /**
   * Compiles a `return` statement.
   */
  compileReturn() {}

  /**
   * Compiles an expression.
   */
  compileExpression() {}

  /**
   * Compiles a term.
   */
  compileTerm() {}

  /**
   * Compiles a (possibly empty) comma-separated list of expressions.
   * @returns An integer representing the number of expressions in the list.
   */
  compileExpressionList() {
    return 0;
  }
}

const inputPath = process.argv[2];
const isDir = lstatSync(inputPath).isDirectory();

let jackFiles = [];
let outputName = "";

if (isDir) {
  jackFiles = readdirSync(inputPath)
    .filter((e) => e.endsWith(".jack"))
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

  switch (tokenizer.tokenType()) {
    case "IDENTIFIER":
      console.log(tokenizer.identifier());
      break;
    case "INT_CONST":
      console.log(tokenizer.intVal());
      break;
    case "KEYWORD":
      console.log(tokenizer.keyWord());
      break;
    case "STRING_CONST":
      console.log(tokenizer.stringVal());
      break;
    case "SYMBOL":
      console.log(tokenizer.symbol());
      break;
  }
}
