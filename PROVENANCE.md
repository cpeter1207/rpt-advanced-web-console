# Controller provenance and licenses

The console is derived from `web/console` in `cpeter1207/rpt_advanced` at
`66863dd049f78181aa5ea024f04eede60e1f6503`. Its 15 path-specific commits were
replayed at this repository's root with their original authors, author dates
and messages. The application uses the controller's published HAL, status and
WebRTC interfaces. The source controller's approved React design and
implementation checklist remain the records for accessibility and operational
acceptance. [Approved design](https://github.com/cpeter1207/rpt_advanced/blob/66863dd049f78181aa5ea024f04eede60e1f6503/docs/superpowers/specs/2026-11-27-controller-react-management-design.md) · [Implementation checklist](https://github.com/cpeter1207/rpt_advanced/blob/66863dd049f78181aa5ea024f04eede60e1f6503/docs/superpowers/plans/2026-11-27-controller-react-management-implementation.md)

The build compiles and checks the reviewed Fluent mapping against exact copies
of the controller's source contracts. When either input changes upstream,
update the paired files from a known controller revision and rerun
`npm run check` and `npm test`.

| Local input | Controller path | SHA-256 |
| --- | --- | --- |
| `contracts/repeater-management.schema.json` | `repeater-management.schema.json` | `58e9b2d838a1b669869b438e3b0bd65a8b359a24cedc0ec1ed66a20d15d325ab` |
| `contracts/controller-react-fluent-mapping.tsv` | `docs/superpowers/specs/controller-react-fluent-mapping.tsv` | `bb7cd55d88ce3b7ad6cc18f2a7269009612ecf41d6cb34bf4e92ff7d2f8ae03e` |

## Console license and browser dependencies

The console source and its contract inputs are licensed under
GPL-2.0-or-later. [COPYING](COPYING) contains GPL version 2 and
[COPYING-GPL-3](COPYING-GPL-3) contains GPL version 3. The combined browser
bundle is conveyed under GPL version 3, which is compatible with its
Apache-2.0 dependency. [Apache Software Foundation guidance](https://www.apache.org/licenses/GPL-compatibility.html)

| Runtime component | License |
| --- | --- |
| `@fluent/bundle` | Apache-2.0 |
| `lucide-react` | ISC with MIT notices for inherited Feather icons |
| `react`, `react-dom`, `scheduler` | MIT |

The npm lock file records exact versions and integrity hashes. Vite retains
third-party attribution in `dist/licenses.md`. The build adds the complete
GNU GPL version 3 and Apache-2.0 texts and Fluent's upstream notice, which is
absent from its published npm package. [Fluent 0.19.1 license and notices](https://github.com/projectfluent/fluent.js/tree/88582193c29a689241a4f7b2ca7086c802840264)

Release assets include a corresponding source archive built from the same
revision and identified in the bundle's license document. The archive
includes Debian build instructions, compiler inputs, and the npm lock file
that identifies exact dependencies. To unpack it, extract the release's
source archive and run `dpkg-source -x` on its `.dsc` file. Then follow the
development and Debian package instructions in [README.md](README.md).
Distributors must keep the matching source available to binary recipients.
[GNU GPL version 3](https://www.gnu.org/licenses/gpl-3.0.en.html)
