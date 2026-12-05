# v1.0.3

- Add Flink 1.20 SQL Gateway profile setup, connection checks, and SQL file execution with results.
- Add SQL result paging and row limits, INSERT job links, SQL examples, and a local SQL Gateway service.
- Add read-only cluster profiles and enforce the SQL statement allow-list before execution.
- Add a typed JobSpec validator/compiler, live DESCRIBE schema resolution, and the New Job wizard.
- Add job-spec examples, a file-based word producer, and optional live-gateway integration tests.
- Move development data producers into tools and add an atomic event-time JSON producer.
- Add event-time watermarks, processing time, idle-timeout settings, window aggregates, Top-N, and
  deduplication to the JobSpec compiler and wizard, with Flink 1.20 changelog-aware sink validation.
- Add Spec C–H window, Top-N, and deduplication templates and update the producer and SQL support docs.
- Add bounded source/per-step Job Designer previews with changelog final-state display, cancellation,
  local JSONL/CSV schema inference, and end-to-end manual QA instructions.
- Redesign the Job Designer with a pipeline rail, per-step editors, and a Schema / Preview / SQL inspector
  for the source, each step, and the sink.
- Redesign the detail panels with summary tiles, status badges, filterable tables, and readable
  values: job overview with vertex status, execution plan, exceptions with root cause, checkpoints,
  backpressure, watermarks, configuration, environment, Task Manager details, and thread dumps.
- Show log files with line numbers, error and warning highlighting, a line filter, level buttons, and
  a wrap toggle.
- Redesign SQL results with a run summary, per-statement cards, change-kind tags (+I, -U, +U, -D),
  and an Open job link for INSERT statements.
- Redesign the metrics chart with a searchable metric list, current, min, avg, and max values, axis
  labels, and a title naming the cluster and resource.
- Show JobManager metric values on the cluster overview.
- Do not cancel the job submitted by an INSERT statement when the SQL result row limit is reached.
- Ask for confirmation before running INSERT, DROP, ALTER, TRUNCATE, DELETE, UPDATE, and other
  statements that may submit jobs; log SQL runs to a shared Flink output channel.
- Run SQL from the editor title and context menus, and hide commands that need a tree item from the
  Command Palette.
- Add README sections on test data and checking job output, and a screenshot gallery.

# v1.0.2

- Add job restart from tracked savepoints, JAR application submission, and a Jars upload button.
- Refresh the JAR list after uploads and deletions.
- Add job status, accumulator, execution result, resource requirement, and rescaling views.
- Add vertex and subtask diagnostics, aggregate job and Task Manager metrics, and job-specific log
  URLs.
- Match JAR planning, job submission, savepoint, and savepoint-disposal requests to the Flink REST API specification.
- Enable cluster operations by default and remove the read-only profile option.
- Improve detail panels so long key labels do not wrap.

# v1.0.0
    -initial release
