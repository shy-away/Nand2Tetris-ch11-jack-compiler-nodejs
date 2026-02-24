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
  static regexStripComments = /(\/\/.*)|(\/\*[\n\w\W]*?(?:\*\/))/g;
  static regexAllTokens =
    /(\"[\w\W\s]*?\")|(class|constructor|function|method|field|static|var|int|char|boolean|void|true|false|null|this|let|do|if|else|while|return)|(\{|\}|\(|\)|\[|\]|\.|,|;|\+|-|\*|\/|\&|\||<|>|=|~)|\d+|([a-zA-Z_]+\w*)/g;
  static regexKeyword =
    /^(class|constructor|function|method|field|static|var|int|char|boolean|void|true|false|null|this|let|do|if|else|while|return)$/;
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

    this.currentTokenIndex = 0;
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
   * Lookahead n places.
   * @param {number} n The number of elements to lookahead
   * @returns An array [tokenType, tokenValue]
   */
  lookahead(n) {
    this.currentTokenIndex += n;

    const tokenType = this.tokenType();
    const tokenValue = this._currentToken();

    this.currentTokenIndex -= n;

    return [tokenType, tokenValue];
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
    } else if (JackTokenizer.regexStringConst.test(currentToken)) {
      return "STRING_CONST";
    } else if (JackTokenizer.regexSymbol.test(currentToken)) {
      return "SYMBOL";
    } else if (JackTokenizer.regexIdentifier.test(currentToken)) {
      return "IDENTIFIER";
    } else if (JackTokenizer.regexIntConst.test(currentToken)) {
      return "INT_CONST";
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
  static keywordConstants = ["TRUE", "FALSE", "NULL", "THIS"];
  static unaryOps = ["-", "~"];
  static variableKinds = ["FIELD", "STATIC", "ARG", "VAR"];
  static kindsSegmentsMap = {
    FIELD: "THIS",
    STATIC: "STATIC",
    ARG: "ARGUMENT",
    VAR: "LOCAL",
  }; // TODO: refactor other switch statements to use this map

  /**
   * Creates a new compilation engine with the given input and output.
   * @param {string} input The name of the file to be compiled
   * @param {string} output The name of the output file
   */
  constructor(input, output) {
    this.tokenizer = new JackTokenizer(input);
    this.className = path.basename(input, ".jack");
    this.writer = createWriteStream(output); // TODO: remove after writing VM commands is complete
    this.vmWriter = new VMWriter(output.slice(0, -4) + ".vm"); // TODO: refactor so that the engine itself is given the correct .vm output file name
    this.indents = [];
    this.labelIndex = 0;

    this.symbolTableClass = new SymbolTable();
    this.symbolTableSubroutine = new SymbolTable();

    this.currentSubroutineType = "";
    this.currentSubroutineName = "";
  }

  /**
   * Generate an auto-incrementing label.
   * @returns A new label to use
   */
  getNewLabel() {
    return `${this.className}_${this.labelIndex++}`;
  }

  /**
   * Write to the output with proper indentation. Automatically handles newlines.
   * @param {string} str The string to write
   */
  writeWithIndents(str) {
    this.writer.write(this.indents.join("") + str + "\n");
  }

  /**
   * Write an opening tag to the output. Adds a layer of indentation.
   * @param {string} tagName The name of the tag, without any symbols (e.g. tagName of "class" writes `<class>`)
   */
  writeOpen(tagName) {
    this.writeWithIndents(`<${tagName}>`);
    this.indents.push("  ");
  }

  /**
   * Write a closing tag to the output. Removes a layer of indentation.
   * @param {string} tagName The name of the tag, without any symbols (e.g. tagName of "class" writes `</class>`)
   */
  writeClose(tagName) {
    this.indents.pop();
    this.writeWithIndents(`</${tagName}>`);
  }

  /**
   * Process the current token, given an expected token type and optional value type(s) for keywords and symbols. Advances the tokenizer.
   * @param {string} expectedType The token type expected
   * @param {string | Array<string>} expectedVals The value type(s) expected (defaults to `null`)
   * @returns The current token
   */
  process(expectedType, expectedVals = null) {
    // console.log(this.tokenizer.tokenType(), this.tokenizer._currentToken());

    if (typeof expectedVals === "string") {
      expectedVals = [expectedVals];
    }

    const tokenType = this.tokenizer.tokenType();

    if (tokenType !== expectedType) {
      throw new Error(
        `Expected type '${expectedType}' but found '${tokenType}'`,
      );
    }

    let val;

    switch (tokenType) {
      case "KEYWORD":
        val = this.tokenizer.keyWord();

        if (!expectedVals.includes(val)) {
          throw new Error(
            `Expected keyword in ${expectedVals} but found '${val}'`,
          );
        }

        this.writeWithIndents(
          `<keyword> ${val.toLocaleLowerCase()} </keyword>`,
        );
        break;

      // case "IDENTIFIER":
      //   this.writeWithIndents(
      //     `<identifier> ${this.tokenizer.identifier()} </identifier>`,
      //   );
      //   break;

      case "INT_CONST":
        val = this.tokenizer.intVal();

        this.writeWithIndents(`<integerConstant> ${val} </integerConstant>`);
        break;

      case "STRING_CONST":
        val = this.tokenizer.stringVal();

        this.writeWithIndents(`<stringConstant> ${val} </stringConstant>`);
        break;

      case "SYMBOL":
        val = this.tokenizer.symbol();

        if (!expectedVals.includes(val)) {
          throw new Error(
            `Expected symbol in ${expectedVals} but found '${val}'`,
          );
        }

        this.writeWithIndents(`<symbol> ${xmlSymbolFilter(val)} </symbol>`);
        break;
    }

    this.tokenizer.advance();

    return val;
  }

  /**
   * Process all identifiers. (This operation is separate from main `process()` method because this method requires different context.)
   * @param {boolean} isDeclaration Context flag indicating whether the identifier is being declared or simply used
   * @param {("STATIC"|"FIELD"|"ARG"|"VAR"|"CLASS"|"SUBROUTINE")} category The category of the identifier. Must be defined if isDeclaration is true OR if category is "CLASS" or "SUBROUTINE".
   * @param {string} type The type of the identifier. Must be defined if isDeclaration is true AND category is "STATIC", "FIELD", "ARG", or "VAR".
   * @returns The current identifier token
   */
  processIdentifier(isDeclaration, category = undefined, type = undefined) {
    // console.log("IDENTIFIER", this.tokenizer._currentToken());

    if (this.tokenizer.tokenType() !== "IDENTIFIER") {
      throw new Error(
        `Expected identifier but found '${this.tokenizer._currentToken()}' with type ${this.tokenizer.tokenType()}`,
      );
    }

    const currentIdentifier = this.tokenizer.identifier();
    let index;

    this.writeOpen("identifierInfo");

    // IF isDeclaration is false:
    // check if it's already in stSubroutine
    // if not, check if it's already in stClass
    // if not, the current identifier must be a subroutine or class (assuming no errors).

    // ELSE (if isDeclaration is true)...

    // IF category is "STATIC" or "FIELD":
    // check if it's already in stClass
    // if yes, throw an error. This variable has already been declared.
    // if not, define it in stClass

    // IF category is "ARG" or "VAR":
    // check if it's already in stSubroutine
    // if yes, throw an error. This variable has already been declared.
    // if not, define it in stSubroutine

    // IF category is "CLASS":
    // check that this is the same as the name of the file
    // if not, throw an error. Class name does not match file name
    // Note: this should only execute once per file, right at the beginning.

    if (!isDeclaration) {
      const subroutineKind =
        this.symbolTableSubroutine.kindOf(currentIdentifier);

      if (subroutineKind === "NONE") {
        const classKind = this.symbolTableClass.kindOf(currentIdentifier);

        if (classKind === "NONE") {
          // must be a subroutine or class
          // if it is a subroutine, category will already be "SUBROUTINE", otherwise it will be undefined
          category = category ?? "CLASS";
        } else {
          category = classKind;
          type = this.symbolTableClass.typeOf(currentIdentifier);
          index = this.symbolTableClass.indexOf(currentIdentifier);
        }
      } else {
        category = subroutineKind;
        type = this.symbolTableSubroutine.typeOf(currentIdentifier);
        index = this.symbolTableSubroutine.indexOf(currentIdentifier);
      }
    } else {
      if (category === "STATIC" || category === "FIELD") {
        if (this.symbolTableClass.kindOf(currentIdentifier) === category) {
          throw new Error(
            `Variable '${currentIdentifier}' of kind ${category} already previously defined in class scope`,
          );
        }

        this.symbolTableClass.define(currentIdentifier, type, category);
        index = this.symbolTableClass.indexOf(currentIdentifier);
      } else if (category === "ARG" || category === "VAR") {
        if (this.symbolTableSubroutine.kindOf(currentIdentifier) === category) {
          throw new Error(
            `Variable '${currentIdentifier}' of kind ${category} already previously defined in subroutine scope`,
          );
        }

        this.symbolTableSubroutine.define(currentIdentifier, type, category);
        index = this.symbolTableSubroutine.indexOf(currentIdentifier);
      } else if (category === "CLASS") {
        if (currentIdentifier !== this.className) {
          throw new Error(
            `Class name '${currentIdentifier}' does not match file name '${this.className}'`,
          );
        }
      }
    }

    this.writeWithIndents(
      `<identifierName> ${currentIdentifier} </identifierName>`,
    );
    this.writeWithIndents(
      `<identifierCategory> ${category} </identifierCategory>`,
    );
    if (CompilationEngine.variableKinds.includes(category)) {
      this.writeWithIndents(`<identifierIndex> ${index} </identifierIndex>`);
    }
    this.writeWithIndents(
      `<identifierUsage> ${isDeclaration ? "declaring" : "using"} </identifierUsage>`,
    );

    this.writeClose("identifierInfo");

    this.tokenizer.advance();

    return currentIdentifier;
  }

  /**
   * Compiles a complete class.
   */
  compileClass() {
    this.writeOpen("class");

    this.process("KEYWORD", "CLASS");
    this.processIdentifier(true, "CLASS");
    this.vmWriter.writeLn(`// Compiled ${this.className}.jack:`, false);

    this.process("SYMBOL", "{");

    while (
      this.tokenizer.tokenType() === "KEYWORD" &&
      (this.tokenizer.keyWord() === "FIELD" ||
        this.tokenizer.keyWord() === "STATIC")
    ) {
      this.compileClassVarDec();
    }

    while (
      this.tokenizer.tokenType() === "KEYWORD" &&
      (this.tokenizer.keyWord() === "CONSTRUCTOR" ||
        this.tokenizer.keyWord() === "FUNCTION" ||
        this.tokenizer.keyWord() === "METHOD")
    ) {
      this.compileSubroutine();
    }

    this.process("SYMBOL", "}");

    this.writeClose("class");
  }

  /**
   * Compiles a static variable declaration, or a field declaration.
   */
  compileClassVarDec() {
    this.writeOpen("classVarDec");

    // ('static' | 'field')

    const staticOrField = ["STATIC", "FIELD"];

    let category;

    if (
      this.tokenizer.tokenType() === "KEYWORD" &&
      staticOrField.includes(this.tokenizer.keyWord())
    ) {
      category = this.process("KEYWORD", staticOrField);
    } else {
      throw new Error(
        `Expected keyword in ${staticOrField}, but found ${this.tokenizer._currentToken()}`,
      );
    }

    const type = this._processType();

    this.processIdentifier(true, category, type);

    while (
      this.tokenizer.tokenType() === "SYMBOL" &&
      this.tokenizer.symbol() === ","
    ) {
      this.process("SYMBOL", ",");
      this.processIdentifier(true, category, type);
    }

    this.process("SYMBOL", ";");

    this.writeClose("classVarDec");
  }

  /**
   * Helper method for processing/compiling types. (Types aren't non-termials, so they don't get their own `compile` method.)
   * @returns The type processed.
   */
  _processType() {
    const intCharOrBool = ["INT", "CHAR", "BOOLEAN"];

    if (
      this.tokenizer.tokenType() === "KEYWORD" &&
      intCharOrBool.includes(this.tokenizer.keyWord())
    ) {
      return this.process("KEYWORD", intCharOrBool);
    } else if (this.tokenizer.tokenType() === "IDENTIFIER") {
      return this.processIdentifier(false, "CLASS");
    } else {
      throw new Error(
        `Expected keyword in ${intCharOrBool} or identifier, but found ${this.tokenizer._currentToken()}`,
      );
    }
  }

  /**
   * Compiles a complete method, function, or constructor.
   */
  compileSubroutine() {
    this.writeOpen("subroutineDec");

    // ('constructor' | 'function' | 'method')

    const subroutineKeywords = ["CONSTRUCTOR", "FUNCTION", "METHOD"];

    if (
      this.tokenizer.tokenType() === "KEYWORD" &&
      subroutineKeywords.includes(this.tokenizer.keyWord())
    ) {
      this.currentSubroutineType = this.process("KEYWORD", subroutineKeywords);
    } else {
      throw new Error(
        `Expected keyword in ${subroutineKeywords}, but found ${this.tokenizer._currentToken()}`,
      );
    }

    if (this.currentSubroutineType === "METHOD") {
      this.symbolTableSubroutine.define("this", this.className, "ARG");
    }

    let returnType;

    if (
      this.tokenizer.tokenType() === "KEYWORD" &&
      this.tokenizer.keyWord() === "VOID"
    ) {
      returnType = this.process("KEYWORD", "VOID");
    } else {
      returnType = this._processType();
    }

    const subroutineName = this.processIdentifier(true, "SUBROUTINE");
    this.currentSubroutineName = subroutineName;

    this.process("SYMBOL", "(");

    this.compileParameterList();

    this.process("SYMBOL", ")");

    this.compileSubroutineBody();

    this.writeClose("subroutineDec");

    // console.log(`symbol table for subroutine ${subroutineName}:`);
    // console.log(this.symbolTableSubroutine.table);

    this.symbolTableSubroutine.reset();
  }

  /**
   * Compiles a (possibly empty) parameter list. Does not handle the enclosing parentheses tokens `(` and `)`.
   */
  compileParameterList() {
    this.writeOpen("parameterList");

    const intCharOrBool = ["INT", "CHAR", "BOOLEAN"];

    if (
      (this.tokenizer.tokenType() === "KEYWORD" &&
        intCharOrBool.includes(this.tokenizer.keyWord())) ||
      this.tokenizer.tokenType() === "IDENTIFIER"
    ) {
      let type = this._processType();

      this.processIdentifier(true, "ARG", type);

      while (
        this.tokenizer.tokenType() === "SYMBOL" &&
        this.tokenizer.symbol() === ","
      ) {
        this.process("SYMBOL", ",");

        type = this._processType();

        this.processIdentifier(true, "ARG", type);
      }
    }

    this.writeClose("parameterList");
  }

  /**
   * Compiles a subroutine's body.
   */
  compileSubroutineBody() {
    this.writeOpen("subroutineBody");

    this.process("SYMBOL", "{");

    while (
      this.tokenizer.tokenType() === "KEYWORD" &&
      this.tokenizer.keyWord() === "VAR"
    ) {
      this.compileVarDec();
    }

    this.vmWriter.writeFunction(
      this.className + "." + this.currentSubroutineName,
      this.symbolTableSubroutine.varCount("VAR"),
    );

    if (this.currentSubroutineType === "CONSTRUCTOR") {
      this.vmWriter.writePush("CONSTANT", this.symbolTableClass.countField);
      this.vmWriter.writeCall("Memory.alloc", 1);
      this.vmWriter.writePop("POINTER", 0);
    } else if (this.currentSubroutineType === "METHOD") {
      this.vmWriter.writePush("ARGUMENT", 0);
      this.vmWriter.writePop("POINTER", 0);
    }

    this.compileStatements();

    this.process("SYMBOL", "}");

    this.writeClose("subroutineBody");
  }

  /**
   * Compiles a `var` declaration.
   */
  compileVarDec() {
    this.writeOpen("varDec");

    this.process("KEYWORD", "VAR");

    let type = this._processType();

    this.processIdentifier(true, "VAR", type);

    while (
      this.tokenizer.tokenType() === "SYMBOL" &&
      this.tokenizer.symbol() === ","
    ) {
      this.process("SYMBOL", ",");

      this.processIdentifier(true, "VAR", type);
    }

    this.process("SYMBOL", ";");

    this.writeClose("varDec");
  }

  /**
   * Compiles a sequence of statements. Does not handle the enclosing curly brace tokens `{` and `}`.
   */
  compileStatements() {
    this.writeOpen("statements");

    const statementKeywords = ["LET", "IF", "WHILE", "DO", "RETURN"];

    while (
      this.tokenizer.tokenType() === "KEYWORD" &&
      statementKeywords.includes(this.tokenizer.keyWord())
    ) {
      const currentStatement = this.tokenizer.keyWord();

      switch (currentStatement) {
        case "LET":
          this.compileLet();
          break;
        case "IF":
          this.compileIf();
          break;
        case "WHILE":
          this.compileWhile();
          break;
        case "DO":
          this.compileDo();
          break;
        case "RETURN":
          this.compileReturn();
          break;
      }
    }

    this.writeClose("statements");
  }

  /**
   * Compiles a `let` statement.
   */
  compileLet() {
    let isArray = false;

    this.writeOpen("letStatement");

    this.process("KEYWORD", "LET");

    const variableName = this.processIdentifier(false);

    if (
      this.tokenizer.tokenType() === "SYMBOL" &&
      this.tokenizer.symbol() === "["
    ) {
      isArray = true;
      let arrVarIndex;
      let arrVarKind = this.symbolTableSubroutine.kindOf(variableName);
      if (arrVarKind === "NONE") {
        arrVarKind = this.symbolTableClass.kindOf(variableName);
        if (arrVarKind === "NONE") {
          throw new Error(`Undeclared variable '${variableName}'`);
        }
        arrVarIndex = this.symbolTableClass.indexOf(variableName);
      } else {
        arrVarIndex = this.symbolTableSubroutine.indexOf(variableName);
      }

      const arrVarSegment = CompilationEngine.kindsSegmentsMap[arrVarKind];

      this.vmWriter.writePush(arrVarSegment, arrVarIndex);

      this.process("SYMBOL", "[");
      this.compileExpression();
      this.process("SYMBOL", "]");

      this.vmWriter.writeArithmetic("ADD");
    }

    this.process("SYMBOL", "=");

    this.compileExpression();

    this.process("SYMBOL", ";");

    if (isArray) {
      this.vmWriter.writePop("TEMP", 0);
      this.vmWriter.writePop("POINTER", 1);
      this.vmWriter.writePush("TEMP", 0);
      this.vmWriter.writePop("THAT", 0);
    } else {
      let variableIndex;
      let variableKind = this.symbolTableSubroutine.kindOf(variableName);
      if (variableKind === "NONE") {
        variableKind = this.symbolTableClass.kindOf(variableName);
        if (variableKind === "NONE") {
          throw new Error(`Undeclared variable '${variableName}'`);
        }
        variableIndex = this.symbolTableClass.indexOf(variableName);
      } else {
        variableIndex = this.symbolTableSubroutine.indexOf(variableName);
      }

      switch (variableKind) {
        case "FIELD":
          this.vmWriter.writePop("THIS", variableIndex);
          break;
        case "STATIC":
          this.vmWriter.writePop("STATIC", variableIndex);
          break;
        case "ARG":
          this.vmWriter.writePop("ARGUMENT", variableIndex);
          break;
        case "VAR":
          this.vmWriter.writePop("LOCAL", variableIndex);
          break;
      }
    }

    this.writeClose("letStatement");
  }

  /**
   * Compiles an `if` statement, possibly with a trailing `else` clause.
   */
  compileIf() {
    const label1 = this.getNewLabel();
    const label2 = this.getNewLabel();

    this.writeOpen("ifStatement");

    this.process("KEYWORD", "IF");

    this.process("SYMBOL", "(");

    this.compileExpression();

    this.process("SYMBOL", ")");

    this.vmWriter.writeArithmetic("NOT");
    this.vmWriter.writeIf(label1);

    this.process("SYMBOL", "{");

    this.compileStatements();

    this.process("SYMBOL", "}");

    this.vmWriter.writeGoto(label2);

    this.vmWriter.writeLabel(label1);

    if (
      this.tokenizer.tokenType() === "KEYWORD" &&
      this.tokenizer.keyWord() === "ELSE"
    ) {
      this.process("KEYWORD", "ELSE");

      this.process("SYMBOL", "{");

      this.compileStatements();

      this.process("SYMBOL", "}");
    }

    this.vmWriter.writeLabel(label2);

    this.writeClose("ifStatement");
  }

  /**
   * Compiles a `while` statement.
   */
  compileWhile() {
    const label1 = this.getNewLabel();
    const label2 = this.getNewLabel();

    this.writeOpen("whileStatement");

    this.process("KEYWORD", "WHILE");

    this.vmWriter.writeLabel(label1);

    this.process("SYMBOL", "(");

    this.compileExpression();

    this.process("SYMBOL", ")");

    this.vmWriter.writeArithmetic("NOT");
    this.vmWriter.writeIf(label2);

    this.process("SYMBOL", "{");

    this.compileStatements();

    this.process("SYMBOL", "}");

    this.vmWriter.writeGoto(label1);
    this.vmWriter.writeLabel(label2);

    this.writeClose("whileStatement");
  }

  /**
   * Compiles a `do` statement.
   */
  compileDo() {
    this.writeOpen("doStatement");

    this.process("KEYWORD", "DO");

    this.compileTerm(false);

    this.vmWriter.writePop("TEMP", 0);

    this.process("SYMBOL", ";");

    this.writeClose("doStatement");
  }

  /**
   * Compiles a `return` statement.
   */
  compileReturn() {
    this.writeOpen("returnStatement");

    this.process("KEYWORD", "RETURN");

    if (
      !(
        this.tokenizer.tokenType() === "SYMBOL" &&
        this.tokenizer.symbol() === ";"
      )
    ) {
      this.compileExpression();
    } else {
      this.vmWriter.writePush("CONSTANT", 0);
    }
    this.vmWriter.writeReturn();

    this.process("SYMBOL", ";");

    this.writeClose("returnStatement");
  }

  /**
   * Compiles an expression.
   */
  compileExpression() {
    this.writeOpen("expression");

    const ops = ["+", "-", "*", "/", "&", "|", "<", ">", "="];

    this.compileTerm();

    while (
      this.tokenizer.tokenType() === "SYMBOL" &&
      ops.includes(this.tokenizer.symbol())
    ) {
      const op = this.process("SYMBOL", ops);

      this.compileTerm();

      switch (op) {
        case "+":
          this.vmWriter.writeArithmetic("ADD");
          break;
        case "-":
          this.vmWriter.writeArithmetic("SUB");
          break;
        case "*":
          this.vmWriter.writeCall("Math.multiply", 2);
          break;
        case "/":
          this.vmWriter.writeCall("Math.divide", 2);
          break;
        case "&":
          this.vmWriter.writeArithmetic("AND");
          break;
        case "|":
          this.vmWriter.writeArithmetic("OR");
          break;
        case "<":
          this.vmWriter.writeArithmetic("LT");
          break;
        case ">":
          this.vmWriter.writeArithmetic("GT");
          break;
        case "=":
          this.vmWriter.writeArithmetic("EQ");
          break;
      }
    }

    this.writeClose("expression");
  }

  /**
   * Compiles a term.
   */
  compileTerm(needsTags = true) {
    const [lookaheadType, lookaheadVal] = this.tokenizer.lookahead(1);

    const tokenType = this.tokenizer.tokenType();

    if (needsTags) {
      this.writeOpen("term");
    }

    if (
      tokenType === "IDENTIFIER" &&
      lookaheadType === "SYMBOL" &&
      (lookaheadVal === "(" || lookaheadVal === ".")
    ) {
      if (lookaheadVal === "(") {
        const subroutineCalled = this.processIdentifier(false, "SUBROUTINE");
        this.process("SYMBOL", "(");
        const nArgs = this.compileExpressionList();
        this.process("SYMBOL", ")");

        this.vmWriter.writePush("POINTER", 0);
        this.vmWriter.writeCall(
          this.className + "." + subroutineCalled,
          nArgs + 1,
        );
      } else if (lookaheadVal === ".") {
        const classOrVarName = this.processIdentifier(false);
        this.process("SYMBOL", ".");
        const subroutineCalled = this.processIdentifier(false, "SUBROUTINE");
        this.process("SYMBOL", "(");
        const nArgs = this.compileExpressionList();
        this.process("SYMBOL", ")");

        let classOrVarType;
        let varIndex;
        let classOrVarKind = this.symbolTableSubroutine.kindOf(classOrVarName);
        if (classOrVarKind === "NONE") {
          classOrVarKind = this.symbolTableClass.kindOf(classOrVarName);
          if (classOrVarKind === "NONE") {
            // function or constructor
            this.vmWriter.writeCall(
              classOrVarName + "." + subroutineCalled,
              nArgs,
            );
          } else {
            // class-level object
            classOrVarType = this.symbolTableClass.typeOf(classOrVarName);
            varIndex = this.symbolTableClass.indexOf(classOrVarName);

            if (classOrVarKind === "STATIC") {
              this.vmWriter.writePush("STATIC", varIndex);
            } else {
              this.vmWriter.writePush("THIS", varIndex);
            }

            this.vmWriter.writeCall(
              classOrVarType + "." + subroutineCalled,
              nArgs + 1,
            );
          }
        } else {
          // subroutine-level object
          classOrVarType = this.symbolTableSubroutine.typeOf(classOrVarName);
          varIndex = this.symbolTableSubroutine.indexOf(classOrVarName);

          if (classOrVarKind === "ARG") {
            this.vmWriter.writePush("ARGUMENT", varIndex);
          } else {
            this.vmWriter.writePush("LOCAL", varIndex);
          }

          this.vmWriter.writeCall(
            classOrVarType + "." + subroutineCalled,
            nArgs + 1,
          );
        }
      }
    } else {
      if (tokenType === "INT_CONST") {
        const int = this.process("INT_CONST");
        this.vmWriter.writePush("CONSTANT", int);
      } else if (tokenType === "STRING_CONST") {
        const string = this.process("STRING_CONST");
        this.vmWriter.writePush("CONSTANT", string.length);
        this.vmWriter.writeCall("String.new", 1);

        for (let i = 0; i < string.length; i++) {
          this.vmWriter.writePush("CONSTANT", string.charCodeAt(i));
          this.vmWriter.writeCall("String.appendChar", 2);
        }
      } else if (
        tokenType === "KEYWORD" &&
        CompilationEngine.keywordConstants.includes(
          this.tokenizer.keyWord().toLocaleUpperCase(),
        )
      ) {
        const keywordConstant = this.process(
          "KEYWORD",
          CompilationEngine.keywordConstants,
        );

        switch (keywordConstant) {
          case "TRUE":
            this.vmWriter.writePush("CONSTANT", 1);
            this.vmWriter.writeArithmetic("NEG");
            break;
          case "FALSE":
          case "NULL":
            this.vmWriter.writePush("CONSTANT", 0);
            break;
          case "THIS":
            this.vmWriter.writePush("POINTER", 0);
            break;
        }
      } else if (tokenType === "SYMBOL" && this.tokenizer.symbol() === "(") {
        this.process("SYMBOL", "(");
        this.compileExpression();
        this.process("SYMBOL", ")");
      } else if (
        tokenType === "SYMBOL" &&
        CompilationEngine.unaryOps.includes(this.tokenizer.symbol())
      ) {
        const unaryOp = this.process("SYMBOL", CompilationEngine.unaryOps);
        this.compileTerm();

        switch (unaryOp) {
          case "-":
            this.vmWriter.writeArithmetic("NEG");
            break;
          case "~":
            this.vmWriter.writeArithmetic("NOT");
            break;
        }
      } else if (tokenType === "IDENTIFIER") {
        const variableName = this.processIdentifier(false);

        if (
          this.tokenizer.tokenType() === "SYMBOL" &&
          this.tokenizer.symbol() === "["
        ) {
          let arrVarIndex;
          let arrVarKind = this.symbolTableSubroutine.kindOf(variableName);
          if (arrVarKind === "NONE") {
            arrVarKind = this.symbolTableClass.kindOf(variableName);
            if (arrVarKind === "NONE") {
              throw new Error(`Undeclared variable '${variableName}'`);
            }
            arrVarIndex = this.symbolTableClass.indexOf(variableName);
          } else {
            arrVarIndex = this.symbolTableSubroutine.indexOf(variableName);
          }

          const arrVarSegment = CompilationEngine.kindsSegmentsMap[arrVarKind];

          this.vmWriter.writePush(arrVarSegment, arrVarIndex);

          this.process("SYMBOL", "[");
          this.compileExpression();
          this.process("SYMBOL", "]");

          this.vmWriter.writeArithmetic("ADD");

          this.vmWriter.writePop("POINTER", 1);
          this.vmWriter.writePush("THAT", 0);
        } else {
          let variableIndex;
          let variableKind = this.symbolTableSubroutine.kindOf(variableName);
          if (variableKind === "NONE") {
            variableKind = this.symbolTableClass.kindOf(variableName);
            if (variableKind === "NONE") {
              throw new Error(`Undeclared variable '${variableName}'`);
            }
            variableIndex = this.symbolTableClass.indexOf(variableName);
          } else {
            variableIndex = this.symbolTableSubroutine.indexOf(variableName);
          }

          switch (variableKind) {
            case "FIELD":
              this.vmWriter.writePush("THIS", variableIndex);
              break;
            case "STATIC":
              this.vmWriter.writePush("STATIC", variableIndex);
              break;
            case "ARG":
              this.vmWriter.writePush("ARGUMENT", variableIndex);
              break;
            case "VAR":
              this.vmWriter.writePush("LOCAL", variableIndex);
              break;
          }
        }
      }
    }

    if (needsTags) {
      this.writeClose("term");
    }
  }

  /**
   * Compiles a (possibly empty) comma-separated list of expressions.
   * @returns An integer representing the number of expressions in the list.
   */
  compileExpressionList() {
    this.writeOpen("expressionList");

    let count = 0;

    const tokenType = this.tokenizer.tokenType();

    if (
      tokenType === "INT_CONST" ||
      tokenType === "STRING_CONST" ||
      (tokenType === "KEYWORD" &&
        CompilationEngine.keywordConstants.includes(
          this.tokenizer.symbol().toLocaleUpperCase(),
        )) ||
      (tokenType === "SYMBOL" &&
        (CompilationEngine.unaryOps.includes(this.tokenizer.symbol()) ||
          this.tokenizer.symbol() === "(")) ||
      tokenType === "IDENTIFIER"
    ) {
      this.compileExpression();

      count++;

      while (
        this.tokenizer.tokenType() === "SYMBOL" &&
        this.tokenizer.symbol() === ","
      ) {
        this.process("SYMBOL", ",");

        this.compileExpression();

        count++;
      }
    }

    this.writeClose("expressionList");

    return count;
  }

  /**
   * Closes the write stream.
   */
  close() {
    this.writer.close();
    this.vmWriter.close();
  }
}

/**
 * Track symbol mappings.
 */
class SymbolTable {
  /**
   * Create a new symbol table.
   */
  constructor() {
    this.reset();
  }

  /**
   * Resets all internal variables.
   */
  reset() {
    this.table = [];
    this.countStatic = 0;
    this.countField = 0;
    this.countArg = 0;
    this.countVar = 0;
  }

  /**
   *
   * @param {string} name The name of the new variable
   * @param {string} type The type of the new variable
   * @param {("STATIC"|"FIELD"|"ARG"|"VAR")} kind The kind of variable being added
   */
  define(name, type, kind) {
    let index;

    switch (kind) {
      case "STATIC":
        index = this.countStatic++;
        break;
      case "FIELD":
        index = this.countField++;
        break;
      case "ARG":
        index = this.countArg++;
        break;
      case "VAR":
        index = this.countVar++;
        break;
    }

    this.table.push({
      name,
      type,
      kind,
      index,
    });
  }

  /**
   * Get the count of variables of the kind requested.
   * @param {("STATIC"|"FIELD"|"ARG"|"VAR")} kind The kind of variable
   * @returns The count of the kind of variable requested
   */
  varCount(kind) {
    switch (kind) {
      case "STATIC":
        return this.countStatic;
      case "FIELD":
        return this.countField;
      case "ARG":
        return this.countArg;
      case "VAR":
        return this.countVar;
    }
  }

  /**
   * Get the specified identifier's kind.
   * @param {string} name The name of an identifier
   * @returns The specified identifier's kind, or "NONE" if the identifier is not in the table
   */
  kindOf(name) {
    for (const symbol of this.table) {
      if (symbol.name === name) {
        return symbol.kind;
      }
    }
    return "NONE";
  }

  /**
   * Get the specified variable's type.
   * @param {string} name The name of a variable
   * @returns The specified variable's type
   */
  typeOf(name) {
    for (const symbol of this.table) {
      if (symbol.name === name) {
        return symbol.type;
      }
    }
  }

  /**
   * Get the specified variable's index.
   * @param {string} name The name of a variable
   * @returns The specified variable's index
   */
  indexOf(name) {
    for (const symbol of this.table) {
      if (symbol.name === name) {
        return symbol.index;
      }
    }
  }
}

/**
 * Writes VM commands to a file with a given name.
 */
class VMWriter {
  constructor(outputFile) {
    this.writer = createWriteStream(outputFile);
  }

  /**
   * Generic write method for writing a string to the VM output. Handles newlines and allows control over indentation.
   * @param {string} str The string to write to the output
   * @param {boolean} indented Indent this line? (Defaults to `true`)
   */
  writeLn(str, indented = true) {
    this.writer.write((indented ? "\t\t" : "") + str + "\n");
  }

  /**
   * Writes a VM `push` command.
   * @param {("CONSTANT"|"ARGUMENT"|"LOCAL"|"STATIC"|"THIS"|"THAT"|"POINTER"|"TEMP")} segment The segment to push from
   * @param {number} index The index of the selected segment to push from
   */
  writePush(segment, index) {
    this.writeLn(`push ${segment.toLocaleLowerCase()} ${index}`);
  }

  /**
   * Writes a VM `pop` command.
   * @param {("CONSTANT"|"ARGUMENT"|"LOCAL"|"STATIC"|"THIS"|"THAT"|"POINTER"|"TEMP")} segment The segment to pop into
   * @param {number} index The index of the selected segment to pop into
   */
  writePop(segment, index) {
    this.writeLn(`pop ${segment.toLocaleLowerCase()} ${index}`);
  }

  /**
   * Writes a VM arithmetic-logical command.
   * @param {("ADD"|"SUB"|"NEG"|"EQ"|"GT"|"LT"|"AND"|"OR"|"NOT")} command The command to write
   */
  writeArithmetic(command) {
    this.writeLn(command.toLocaleLowerCase());
  }

  /**
   * Writes a VM `label` command.
   * @param {string} label The label to write
   */
  writeLabel(label) {
    this.writeLn(`label ${label}`, false);
  }

  /**
   * Writes a VM `goto` command.
   * @param {string} label The label to use
   */
  writeGoto(label) {
    this.writeLn(`goto ${label}`);
  }

  /**
   * Writes a VM `if-goto` command.
   * @param {string} label The label to use
   */
  writeIf(label) {
    this.writeLn(`if-goto ${label}`);
  }

  /**
   * Writes a VM `call` command.
   * @param {string} name The name of the function to call (in the form `XXX.yyy`)
   * @param {number} nArgs The number of arguments the function will use
   */
  writeCall(name, nArgs) {
    this.writeLn(`call ${name} ${nArgs}`);
  }

  /**
   * Writes a VM `function` command.
   * @param {string} name The name of the function (in the form `XXX.yyy`)
   * @param {number} nVars The number of variables the function accepts
   */
  writeFunction(name, nVars) {
    this.writeLn(`function ${name} ${nVars}`, false);
  }

  /**
   * Writes a VM `return` command.
   */
  writeReturn() {
    this.writeLn("return");
  }

  /**
   * Closes the output stream.
   */
  close() {
    this.writer.close();
  }
}

const inputPath = process.argv[2];
const isDir = lstatSync(inputPath).isDirectory();

let jackFiles = [];

if (isDir) {
  jackFiles = readdirSync(inputPath)
    .filter((e) => e.endsWith(".jack"))
    .map((f) => path.join(inputPath, f));

  if (jackFiles.length === 0)
    throw new Error("No Jack files in specified directory");
  jackFiles.forEach((e) => {
    if (path.basename(e).slice(0, 1) === e.slice(0, 1).toLocaleLowerCase())
      throw new Error("All Jack files must begin with a capital letter");
  });
} else {
  if (inputPath.slice(-5) !== ".jack")
    throw new Error("Supplied file must have extension .jack");
  if (inputPath.slice(0, 1) === inputPath.slice(0, 1).toLocaleLowerCase())
    throw new Error("Supplied file must begin with a capital letter");

  jackFiles.push(inputPath);
}

for (const jackFile of jackFiles) {
  let outputFile = path.basename(jackFile, ".jack") + ".xml"; // TODO: once all VM translation is done, make output .vm and refactor CompilationEngine
  outputFile = path.join(
    isDir ? inputPath : path.dirname(inputPath),
    outputFile,
  );

  const engine = new CompilationEngine(jackFile, outputFile);

  // console.log(engine.tokenizer._tokens.join(" "));

  engine.compileClass();

  // console.log(`class-level symbol table for ${outputFile}:`);
  // console.log(engine.symbolTableClass.table);

  engine.close();
}

/**
 * Helper function for converting tokens to valid XML.
 * @param {string} symbol The symbol to be potentially mapped to correct XML
 * @returns A symbol guaranteed to work in XML
 */
function xmlSymbolFilter(symbol) {
  const xmlSymbolsTransform = {
    ">": "&gt;",
    "<": "&lt;",
    "&": "&amp;",
    '"': "&quot;",
  };
  if (xmlSymbolsTransform.hasOwnProperty(symbol)) {
    return xmlSymbolsTransform[symbol];
  }

  return symbol;
}
