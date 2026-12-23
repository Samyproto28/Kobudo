CREATE TABLE "findings" (
	"id" text PRIMARY KEY NOT NULL,
	"installation_id" integer NOT NULL,
	"repository_id" integer NOT NULL,
	"repo_full_name" text NOT NULL,
	"pr_number" integer NOT NULL,
	"rule_id" text NOT NULL,
	"file" text NOT NULL,
	"line" integer NOT NULL,
	"severity" text NOT NULL,
	"fingerprint_hex" text NOT NULL,
	"occurrence" integer NOT NULL,
	"status" text NOT NULL,
	"first_seen_head_sha" text NOT NULL,
	"last_seen_head_sha" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "findings_status_check" CHECK ("findings"."status" in ('open', 'resolved')),
	CONSTRAINT "findings_severity_check" CHECK ("findings"."severity" in ('high', 'medium', 'low')),
	CONSTRAINT "findings_line_check" CHECK ("findings"."line" >= 1),
	CONSTRAINT "findings_occurrence_check" CHECK ("findings"."occurrence" >= 1)
);
--> statement-breakpoint
CREATE TABLE "pull_request_states" (
	"installation_id" integer NOT NULL,
	"repository_id" integer NOT NULL,
	"repo_full_name" text NOT NULL,
	"pr_number" integer NOT NULL,
	"comment_id" text,
	"comment_url" text,
	"latest_reviewed_head_sha" text,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"installation_id" integer NOT NULL,
	"repository_id" integer NOT NULL,
	"repo_full_name" text NOT NULL,
	"pr_number" integer NOT NULL,
	"head_sha" text NOT NULL,
	"status" text NOT NULL,
	"outcome" text,
	"check_run_id" text,
	"check_external_id" text NOT NULL,
	"failure_reason" text,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "review_runs_status_check" CHECK ("review_runs"."status" in ('in_progress', 'completed', 'inconclusive')),
	CONSTRAINT "review_runs_outcome_check" CHECK ("review_runs"."outcome" is null or "review_runs"."outcome" in ('no_findings', 'findings'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "findings_identity_unique" ON "findings" USING btree ("repository_id","pr_number","rule_id","file","fingerprint_hex","occurrence");--> statement-breakpoint
CREATE UNIQUE INDEX "pull_request_states_ref_unique" ON "pull_request_states" USING btree ("repository_id","pr_number");--> statement-breakpoint
CREATE UNIQUE INDEX "review_runs_ref_head_unique" ON "review_runs" USING btree ("repository_id","pr_number","head_sha");