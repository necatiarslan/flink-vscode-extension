# Apache Flink Manager for VS Code

<a href="media/readme/cluster-overview.png"><img src="media/readme/thumbs/cluster-overview.png" alt="Apache Flink cluster explorer and cluster overview panel" width="860"></a>

Manage Apache Flink clusters directly from VS Code. Browse jobs, Task Managers, checkpoints, and JARs, inspect diagnostics in dedicated panels, and run cluster operations without leaving your editor.

## Features

### 🌳 Cluster Explorer
- Manage multiple Flink REST endpoints from one Explorer view
- Add, edit, remove, refresh, and test cluster profiles
- Support local clusters and REST URLs behind a proxy or path prefix
- Store profiles in VS Code global state

### 📊 Cluster and Job Insights
- View Flink version, job counts, Task Managers, and slot availability
- Group jobs by status and inspect job details, execution plans, exceptions, and configuration
- Inspect job status, accumulators, execution results, resource requirements, and rescale history
- Browse checkpoint history, checkpoint details, and vertex subtask data
- Inspect vertex and subtask accumulators, attempts, and aggregated metrics
- Open aggregate job and Task Manager metrics, and view job IDs and statuses
- Open resource-specific panels with summaries and tables instead of raw JSON

### 🧭 Task Manager and JobManager Diagnostics
- Inspect Task Manager details, hardware, slots, logs, and aggregate metrics
- View JobManager configuration, runtime environment, and logs, including per-job log URLs
- Open JobManager and Task Manager thread dumps
- Explore vertex details, backpressure, flamegraphs, watermarks, and subtask timings
- Inspect subtask details and metrics, and retrieve attempt details and accumulators

### ⚙️ Flink Operations
- Cancel jobs, trigger checkpoints and savepoints, stop jobs with savepoints, and rescale jobs
- Upload JARs with the **+** action on the Jars tree item; plan, submit jobs or applications from,
  and delete session-cluster JARs
- Track savepoints created by the extension, restart a job from a tracked savepoint, and request
  asynchronous savepoint disposal
- Update job resource requirements and inspect rescale configuration, history, and summaries
- Follow progress for supported asynchronous operations

### 📈 Metrics
- Browse JobManager, Task Manager, job, and vertex metrics
- Chart numeric metrics with periodic samples
- Pause metric polling when the panel is hidden

### 🧾 Flink SQL
- Run the selection or full contents of a `.sql` file through a Flink SQL Gateway
- Review statement results, row kinds, truncation status, and submitted INSERT jobs
- Open an INSERT job directly from the results panel
- Build a streaming job in the **Flink: New Job** wizard with event-time or processing-time sources,
  window aggregates, Top-N, and deduplication; save or load `.flinkjob.json` specs
- Validate generated SQL with the gateway before submitting; the gateway-resolved schema drives column pickers
- Preview the source or any step in a bounded temporary session, with row limits, cancellation,
  changelog inspection, and client-side final-state reduction
- Infer editable source fields from a local JSON Lines or CSV sample; sample contents stay on the host

## Screenshots

Select a thumbnail to open the full-size screenshot.

### Cluster and jobs

<table>
<tr><td align="center" width="50%"><a href="media/readme/cluster-overview.png"><img src="media/readme/thumbs/cluster-overview.png" alt="Cluster overview" width="420"></a><br><sub>Cluster overview</sub></td><td align="center" width="50%"><a href="media/readme/job-overview.png"><img src="media/readme/thumbs/job-overview.png" alt="Job overview" width="420"></a><br><sub>Job overview</sub></td></tr>
<tr><td align="center" width="50%"><a href="media/readme/job-execution-plan.png"><img src="media/readme/thumbs/job-execution-plan.png" alt="Job execution plan" width="420"></a><br><sub>Job execution plan</sub></td></tr>
</table>

### Job Designer

<table>
<tr><td align="center" width="50%"><a href="media/readme/job-designer-source.png"><img src="media/readme/thumbs/job-designer-source.png" alt="Source settings" width="420"></a><br><sub>Source settings</sub></td><td align="center" width="50%"><a href="media/readme/job-designer-source-preview.png"><img src="media/readme/thumbs/job-designer-source-preview.png" alt="Source preview" width="420"></a><br><sub>Source preview</sub></td></tr>
<tr><td align="center" width="50%"><a href="media/readme/job-designer-window-aggregate.png"><img src="media/readme/thumbs/job-designer-window-aggregate.png" alt="Window aggregate step" width="420"></a><br><sub>Window aggregate step</sub></td><td align="center" width="50%"><a href="media/readme/job-designer-top-n.png"><img src="media/readme/thumbs/job-designer-top-n.png" alt="Top-N step" width="420"></a><br><sub>Top-N step</sub></td></tr>
<tr><td align="center" width="50%"><a href="media/readme/job-designer-sink.png"><img src="media/readme/thumbs/job-designer-sink.png" alt="Sink and output schema" width="420"></a><br><sub>Sink and output schema</sub></td><td align="center" width="50%"><a href="media/readme/job-designer-run-settings.png"><img src="media/readme/thumbs/job-designer-run-settings.png" alt="Run settings" width="420"></a><br><sub>Run settings</sub></td></tr>
<tr><td align="center" width="50%"><a href="media/readme/job-designer-sql.png"><img src="media/readme/thumbs/job-designer-sql.png" alt="Generated SQL" width="420"></a><br><sub>Generated SQL</sub></td></tr>
</table>

### Task Managers

<table>
<tr><td align="center" width="50%"><a href="media/readme/taskmanager-details.png"><img src="media/readme/thumbs/taskmanager-details.png" alt="Task Manager details" width="420"></a><br><sub>Task Manager details</sub></td><td align="center" width="50%"><a href="media/readme/taskmanager-logs.png"><img src="media/readme/thumbs/taskmanager-logs.png" alt="Task Manager logs" width="420"></a><br><sub>Task Manager logs</sub></td></tr>
<tr><td align="center" width="50%"><a href="media/readme/taskmanager-metrics.png"><img src="media/readme/thumbs/taskmanager-metrics.png" alt="Task Manager metrics chart" width="420"></a><br><sub>Task Manager metrics chart</sub></td><td align="center" width="50%"><a href="media/readme/taskmanager-thread-dump.png"><img src="media/readme/thumbs/taskmanager-thread-dump.png" alt="Task Manager thread dump" width="420"></a><br><sub>Task Manager thread dump</sub></td></tr>
</table>

### JobManager

<table>
<tr><td align="center" width="50%"><a href="media/readme/jobmanager-configuration.png"><img src="media/readme/thumbs/jobmanager-configuration.png" alt="JobManager configuration" width="420"></a><br><sub>JobManager configuration</sub></td><td align="center" width="50%"><a href="media/readme/jobmanager-environment.png"><img src="media/readme/thumbs/jobmanager-environment.png" alt="JobManager environment" width="420"></a><br><sub>JobManager environment</sub></td></tr>
<tr><td align="center" width="50%"><a href="media/readme/jobmanager-logs.png"><img src="media/readme/thumbs/jobmanager-logs.png" alt="JobManager logs" width="420"></a><br><sub>JobManager logs</sub></td><td align="center" width="50%"><a href="media/readme/jobmanager-metrics.png"><img src="media/readme/thumbs/jobmanager-metrics.png" alt="JobManager metrics chart" width="420"></a><br><sub>JobManager metrics chart</sub></td></tr>
<tr><td align="center" width="50%"><a href="media/readme/jobmanager-thread-dump.png"><img src="media/readme/thumbs/jobmanager-thread-dump.png" alt="JobManager thread dump" width="420"></a><br><sub>JobManager thread dump</sub></td></tr>
</table>

## Getting Started

1. Open the **Apache Flink** icon in the VS Code Activity Bar.
2. Select **Add Cluster** and provide a name and Flink REST URL. For a local cluster, use `http://localhost:8081`.
3. Use the cluster's **Test Connection** action to check the REST API and Flink version.
4. Expand the cluster to browse jobs, Task Managers, JobManager resources, savepoints, and JARs.
   Select a resource to open its detail panel, or expand a job, vertex, JAR, or tracked savepoint
   to access its available actions.

Use **Add Cluster** and **Refresh** in the view title. Cluster actions such as edit, remove, and
test connection are available on the cluster tree item. Use **+** beside **Jars** to upload a JAR.
Expand **Savepoints** and then a tracked savepoint to restart a job from it.

### SQL Gateway setup

The local Compose stack includes a Flink 1.20 SQL Gateway on port 8083. Start it with:

```sh
docker compose up -d
```

Add or edit a cluster profile and set **SQL Gateway URL** to `http://localhost:8083`.
**Test Connection** checks the JobManager REST API and reports the SQL Gateway API versions.
Open a `.sql` file and choose **Flink: Run SQL** from the editor title or context menu. The
default maximum result size is 100 rows; configure `flink.sql.maxRows` and
`flink.sql.statementTimeoutSeconds` in VS Code settings as needed. The timeout is enforced by
the extension because Flink 1.20's SQL Gateway does not implement the optional server-side
`executionTimeout` request field.

Choose **Flink: New Job** from the Command Palette or a gateway-enabled cluster's context menu.
The wizard supports datagen and filesystem sources, filters, projections, JSON extraction,
split-to-rows, grouped aggregates, event-time and processing-time attributes, tumble/hop/cumulate/
session windows, Top-N, deduplication, and print, blackhole, or filesystem sinks. Joins and
Kafka/JDBC connectors are not included. Filesystem sinks require append-only results; the
validator checks changelog compatibility before sending SQL.

The packaged job templates are available under `examples/jobs/`:

- Open [Spec A](examples/jobs/spec-a-aggregate.flinkjob.json) for a JSON filter and aggregate,
  [Spec B](examples/jobs/spec-b-word-count.flinkjob.json) for a watched raw-text word count,
  and Specs C–H for windows, Top-N, and deduplication. Use **Flink: New Job** → **From template**
  to load a starter spec.
- All templates read from `/opt/flink/data/input`. See [Test data](#test-data) to feed them and
  [Checking job output](#checking-job-output) to see their results.

On Flink 1.20, both `keep: first` and `keep: last` deduplication plans are classified as updating
changelogs, so they cannot be written to a filesystem sink under the append-only rule. HOP slide
may exceed its window size in Flink 1.20; the validator follows that behavior rather than imposing
an extra restriction. CUMULATE max size must be a multiple of its step.

The wizard uses a temporary SQL Gateway session to create the source and step views and run
`DESCRIBE`; it then uses the returned Flink schema for column selection and sink generation.
**Validate** runs `EXPLAIN INSERT`; **Submit** requires modal confirmation and refreshes the job
tree after Flink returns a job ID. Close of the SQL session does not cancel the submitted job.

Select **Preview** on the source or any step card to inspect bounded sample rows; the Run tab
previews the final step. Preview sessions are cancelled when a newer preview starts, and the
configured row limit and timeout apply. A preview omits filesystem monitoring and bounds datagen
to `flink.preview.maxRows * 4` records. For a watched filesystem source, it reads files already in
the mounted folder; it does not wait for new files. Empty or timed-out filesystem previews point
out that the folder may be empty or its path may be wrong inside the Flink container.

Use **Infer from sample file...** in the Source tab to inspect a local JSON Lines or CSV file.
Inference reads at most 200 lines or 64 KB, whichever comes first. Review and edit the suggested
fields before applying them; inference never sends sample contents to Flink and never applies
suggestions automatically. A single inferred `TIMESTAMP(3)` field may be suggested as event time,
but that choice also requires explicit user confirmation.

### Test data

The Compose stack mounts the local `flink-data` folder at `/opt/flink/data` in the JobManager,
TaskManager, and SQL Gateway containers, so a file in `flink-data/input` is visible to Flink as
`/opt/flink/data/input/...`. Two development-only producers write sample files there:

| Command | Writes | Feeds |
| --- | --- | --- |
| `npm run produce:events -- flink-data/input` | One JSON event per file, every second | Specs A and C–H |
| `npm run producer:files` | One line of random words per file, every second | Spec B |

Events have this shape, which matches a source schema of `user STRING`, `amount DOUBLE`,
`event_time TIMESTAMP(3)`:

```json
{"user":"carol","amount":42.17,"event_time":"2026-12-05T10:00:00"}
```

- Set the source's timestamp format to **ISO-8601**, as the templates do; the producer does not
  write the default SQL format (`2026-12-05 10:00:00.000`).
- Run one producer at a time, or clear `flink-data/input` when switching. A JSON source fails on
  the first plain-text word file it reads; Flink then keeps restarting the job, and **Preview**
  times out with 0 rows. The job's **Exceptions** view shows `Failed to deserialize JSON`. Move
  stray files out, for example
  `mkdir -p flink-data/words && mv flink-data/input/words-*.txt flink-data/words/`,
  or turn on **Ignore parse errors** on the source.
- To use your own data, put JSON Lines or header-less CSV files (columns in schema order) in
  `flink-data/input`. For a watched source, add new files rather than appending to files Flink has
  already read.

### Checking job output

- **Print sink:** rows go to the TaskManager's standard output. The official Flink image sends that
  to the container console rather than a `.out` file, so the TaskManager **Stdout** log in the tree
  stays empty. Read it with:

  ```sh
  docker compose logs -f taskmanager | grep -E '[+-][IUD]\['
  ```

  Each row is prefixed with its change kind: `+I` insert, `-U`/`+U` update, `-D` delete. Window
  results appear once the watermark passes the window end plus the allowed delay, not continuously.
- **Filesystem sink:** point it at a folder under `/opt/flink/data`, for example
  `/opt/flink/data/output`, and read the files in `flink-data/output`. Files are finalized on each
  checkpoint (every 10 s in the Compose stack); until then they are hidden in-progress files.
- **In the extension:** open the job from the tree. The vertices table shows records moving
  through each step, and **Exceptions** should stay empty. The last vertex's records out stays at 0
  because a sink passes nothing on.

See [docs/manual-qa.md](docs/manual-qa.md) for end-to-end checks covering SQL, templates, preview,
inference, read-only profiles, and packaging.

## Safety and Compatibility

- Cluster profiles can be marked read-only when adding or editing a profile. Read-only profiles
  allow only query, show, explain, and set statements in **Flink: Run SQL**, and block job
  submission and Flink REST mutations such as cancel, savepoint, checkpoint, rescale, and JAR changes.
- Mutating actions require confirmation; stop-with-savepoint and other disruptive actions use modal confirmation.
- The extension currently supports unauthenticated HTTP/HTTPS Flink REST and SQL Gateway endpoints.
  Authentication providers are not included.
- Read-only mode is an extension-side guard, not a substitute for Flink endpoint access controls.
- JAR upload, planning, and job submission are intended for session clusters; these endpoints may
  not be available on application-mode clusters.
- For a reverse proxy, include any required path prefix in the cluster REST URL.


## Support

- Report issues on [GitHub](https://github.com/necatiarslan/flink-vscode-extension/issues)
- Check [CHANGELOG.md](CHANGELOG.md) for version history

## Donate
If you find this extension helpful, consider supporting its development through a donation. Your contributions help maintain and improve the extension.
Click [here](https://github.com/sponsors/necatiarslan) to donate. Thank you for your support!
