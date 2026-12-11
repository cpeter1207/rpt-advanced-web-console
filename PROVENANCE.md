# Controller provenance and licenses

The console is derived from `web/console` in `cpeter1207/rpt_advanced` at
`66863dd049f78181aa5ea024f04eede60e1f6503`. Its 15 path-specific commits were
replayed at this repository's root with their original authors, author dates
and messages. The application uses the controller's published HAL, status and
WebRTC interfaces. The source controller's approved React design and
implementation checklist remain the records for accessibility and operational
acceptance. [Approved design](https://github.com/cpeter1207/rpt_advanced/blob/66863dd049f78181aa5ea024f04eede60e1f6503/docs/superpowers/specs/2026-11-27-controller-react-management-design.md) · [Implementation checklist](https://github.com/cpeter1207/rpt_advanced/blob/66863dd049f78181aa5ea024f04eede60e1f6503/docs/superpowers/plans/2026-11-27-controller-react-management-implementation.md)

The build compiles and checks the reviewed Fluent mapping against the bundled
controller schema. The schema includes the AllStarLink codec contract from
controller revision `50b748357542a3710be7700eff3840c70a890769`. The mapping
extends the original controller catalog with the console's codec labels. The
bundled schema also carries the RF DTMF decoder gain from the initial setup
branch at controller revision `926cd65d1f8e4cc666bf2e5a07978870962c0ad5`, with
contextual labels in the console mapping.
When either input changes, rerun `npm run check` and `npm test`.

| Local input | Controller path | SHA-256 |
| --- | --- | --- |
| `contracts/repeater-management.schema.json` | `repeater-management.schema.json` | `ffd2e9524c50bba59057c3bfbc32369bc17dd8149ed59db9948d1a39b59053e0` |
| `contracts/controller-react-fluent-mapping.tsv` | Based on `docs/superpowers/specs/controller-react-fluent-mapping.tsv` | `b4c14bf803f4773cf25787dadf02f9ad8407497c6c4d724e01d58577336a682c` |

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
