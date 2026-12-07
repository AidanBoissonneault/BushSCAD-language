# BushSCAD CLI

Compile, validate, and export `.bscd` models from a terminal or an automated build.
The `@bushscad/cli` package includes the compiler runtime and fonts. npm installs
OpenCascade as a dependency; no separate CAD application is required.

## Getting started

### Install

Use Node.js **24.12 or later** and npm. The examples in this guide are validated with Node.js 24.12.

```sh
npm install --global @bushscad/cli
bushscad --help
```

For a project-local installation, use `npm install --save-dev @bushscad/cli`
and invoke it with `npx bushscad`. Pin the package version and commit the npm
lockfile for reproducible automation. npm installs the package's bundled runtime
and its dependencies, including the WebAssembly geometry kernel.

### Your first model

Save this complete model as `plate.bscd`:

```bushscad
base_unit = mm;
env thickness fallback 3;
sketch profile = rect(40, 24);
obj plate = extrude(profile, thickness);
```

Check the source, build its geometry, then export an STL:

```sh
bushscad plate.bscd --check
bushscad plate.bscd --build
bushscad plate.bscd --format stl --out plate.stl
```

`--build` validates geometry without opening a viewer. To view models
interactively, use the BushSCAD VS Code extension. See the
[language reference](https://bushscad.byaidan.com/docs/language-basics) for syntax.

## Invocation and options

### Synopsis

```text
bushscad <file.bscd> [--env name=value ...] [--out path] [--format step|stl] [--check] [--build] [--json]
bushscad --help
bushscad --service
```

Pass exactly one source file. Relative input and `--out` paths are relative to
the terminal's current working directory. Quote paths containing spaces:

```sh
bushscad "models/mount plate.bscd" --format=stl --out="build/mount plate.stl"
```

### Options

| Option               | Meaning                                                                                                                                | Default                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `--help`, `-h`       | Print usage to standard error and exit successfully.                                                                                   | No help output                          |
| `--check`            | Parse, resolve, and evaluate the source without running the CAD kernel.                                                                | Export mode                             |
| `--build`            | Build geometry and evaluate design assertions without writing 3D export files. Drawing files requested by the model are still written. | Export mode                             |
| `--format step\|stl` | Choose the 3D export format. Accepts `--format=stl` too.                                                                               | `step`                                  |
| `--out path`         | Set an export file or, for multiple artifacts, an output directory. Accepts `--out=path` too.                                          | Beside the source; see Exporting models |
| `--env name=value`   | Supply an environment override. Repeat for multiple names. Also accepts `-env name=value` and `--env=name=value`.                      | Model fallback                          |
| `--json`             | Write the selected mode's result as JSON to standard output.                                                                           | Human-readable output                   |
| `--service`          | Start the persistent integration service. Must be the first argument.                                                                  | One-shot execution                      |

`--check` takes precedence over `--build` if both are supplied. Neither mode
uses `--format` or `--out` to write a 3D file, although supplied options are still
parsed and validated. With neither mode flag, the CLI exports geometry.
For repeated `--format`, `--out`, or overrides of the same environment name,
the last value wins. There are no `build` or `export` subcommands and no
`--version` option.

## Checking and building

### Check source

```sh
bushscad plate.bscd --check
bushscad plate.bscd --check --json
```

Checking catches syntax, name resolution, and evaluation errors. It does not
prove that CAD operations can build valid geometry or that geometry-dependent
assertions pass. Successful text output starts with `OK`; successful JSON
contains `ok`, `env`, and `elapsedMs`.

### Build geometry and assertions

```sh
bushscad plate.bscd --build
bushscad plate.bscd --build --json
```

Use `--build` when validating a design before manufacture or in CI. Failed
error-severity assertions produce exit status `1`; warning-severity assertions
returned by post-build geometry validation are reported without failing the build.
Assertions resolved during source evaluation currently become compilation errors
when false, even with `warning:`. This includes constant conditions and queries
that can be answered from cached dimension metrics. Text output lists failed validations as
`FAIL` or `WARN`, with source locations. JSON contains `ok`, `validations`,
`joints`, `drawings`, `env`, and `elapsedMs`.

Builds may write DXF or SVG files explicitly requested by drawing declarations.
Use `--check` when you only want source validation without geometry or drawings.

## Exporting models

### STEP and STL

```sh
bushscad plate.bscd
bushscad plate.bscd --format step --out build/plate.step
bushscad plate.bscd --format stl --out build/plate.stl
```

STEP preserves CAD geometry for downstream editing. STL exports a triangle mesh
for tools such as slicers. The `--format` option selects the format: a filename
extension alone does not change it. Run `--build` separately when you need an
assertion gate before export.

### Output paths

For one artifact, the default is `<source-name>.step` or `<source-name>.stl`
beside the input file. `--out` specifies the exact filename. An existing,
extensionless directory is also accepted and receives the source-based filename.
To avoid ambiguity for a new directory, provide a filename inside it.

For multiple artifacts, `--out` is a directory and receives the named outputs.
Without it, the directory is `<source-name>-exports` beside the source.
Parent directories are created as needed. Existing output files are overwritten.
Text output reports each written path; export JSON contains `ok`, `env`,
`elapsedMs`, `artifacts` (objects with `path`), and `drawings`.

### Drawing exports

DXF and SVG are selected inside a model's `drawing` block, rather than with
`--format`. Build and export modes write those drawing files. Relative drawing
export paths are resolved beside the source file and are independent of `--out`.
See [drawing syntax](https://bushscad.byaidan.com/docs/import-and-export#drawing-and-dxf-export).

## Environment overrides

Declare a parameter in the model with `env`, then pass its value at invocation:

```sh
bushscad plate.bscd --build --env thickness=6
bushscad plate.bscd --format stl --env=thickness=6 --out plate-thick.stl
```

Names must start with a letter or underscore and contain only letters, digits,
and underscores. Supply `name=value` as one argument. Values are passed as text
and converted by the language's environment handling; the declaration's fallback
determines its expected type. Boolean values use `true` or `false`. An explicit
CLI override takes priority over the model fallback. The CLI does not automatically
read matching operating-system environment variables; pass them with `--env`.

```sh
bushscad model.bscd --env hole_count=8 --env show_labels=true
bushscad model.bscd --env "label=Mount plate"
```

The latter examples assume matching `env` declarations in `model.bscd`.
Shell quoting keeps a value containing spaces in a single argument. See
[environment variables](https://bushscad.byaidan.com/docs/language-basics#environment-variables)
for declaration syntax and supported value types.

## Automation and diagnostics

### JSON output

```sh
bushscad plate.bscd --build --json
```

Parse standard output as JSON for a completed compile/build/export result.
Compilation failures contain `ok: false` and `errors`, with diagnostics and source
locations. Result fields differ by mode; `env` contains declared parameter
metadata (`name`, `type`, `fallback`, and `span`), rather than effective override values and `elapsedMs` reports elapsed time. `--json` changes reporting, not
whether export or drawing files are written.

Argument errors, help, and unexpected runtime exceptions are text on standard
error, including when `--json` was supplied. Always check the process exit status
before interpreting the result. Human-readable compilation errors also go to
standard error.

### Exit statuses

| Status | Meaning                                                                                                                           |
| ------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `0`    | Success, help, or invocation without arguments (prints usage). Post-build geometry warnings alone also return `0`.                |
| `1`    | Compilation/geometry failure (including a compile-time warning assertion), or an error-severity validation failure in build mode. |
| `2`    | Invalid command-line arguments or an unexpected runtime exception.                                                                |

### CI example

Install the project-local CLI from your committed lockfile, then run a build
gate. These are separate CI steps, each configured to stop on a nonzero status:

```sh
npm ci
npx bushscad plate.bscd --build --json
npx bushscad plate.bscd --format stl --out build/plate.stl
```

### Integration service

`bushscad --service` keeps a geometry worker pool alive and exchanges
newline-delimited JSON over standard input/output. It is intended for editor
and tool integrations. Consumers must handle trace and pool-status messages as
well as final responses. Use the exported `@bushscad/cli/protocol` types; see the
[public protocol definitions](https://github.com/AidanBoissonneault/BushSCAD-Language/blob/main/packages/cli/src/dto/index.ts).
The one-shot flags above do not configure service requests.
