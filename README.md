# Nand2Tetris Jack Compiler in Node.js

My Jack compiler, `jackanalyzer.js`, is a Node script that copmiles Jack programs into VM code built for the Hack computer. It was created for chapters 10 and 11 of the [Nand2Tetris](https://www.nand2tetris.org/) curriculum.

## Usage

The `jackanalyzer.js` script accepts either individual `.jack` files, or a whole directory containing multiple `.jack` files.

### Single File

To compile a single `.jack` file, run the script using the name of the file (with the extension) as an argument. For example, for `Prog.jack` located in the relative directory `./foo/`, you would use:
```
node jackanalyzer.js foo/Prog.jack
```

The output file, `Prog.vm`, would be located in the `foo` directory, next to `Prog.jack`.

### Directory

To compile all `.jack` files in a directory, run the script with the directory as an argument. For example, imagine a relative directory `./Prog/` in which there are three Jack files, `Main.jack`, `Foo.jack`, and `Bar.jack`. To compile the the contents of `./Prog/`, you would use:
```
node jackanalyzer.js Prog
```

The output files, `Main.vm`, `Foo.vm`, and `Bar.vm`, would be located in the `./Prog/` directory, next to the `.jack` file(s) in it.

## Limitations

While this compiler will catch most syntax errors, that is not what it is designed to do. It assumes the supplied Jack code is more or less error-free, although it does allow for leading/trailing space, tabs, and comments, including end-of-line comments `//`, block comments `/* */`, and API comments `/** */`.

This compiler was developed on WSL 2 running Ubuntu 24.04.3 LTS with Node 22.21.1 installed. I can't guarantee that it will work for other setups; notably some path logic may break for Windows machines.

The top of my script contains a shebang (`#!`) line for my personal WSL setup, only so that instead of using `node` every time I call the command, I can call my script directly with `./jackanalyzer.js`. This will not work for others since the file path in the shebang uses my local desktop profile's username. (It's `crapht`, pronounced like "craft.") That's why using `node` every time is what I recommend others to do.
