//! Stage-0 headless CLI prototype and offline evaluation utility for DriftGuard.

#![forbid(unsafe_code)]

use anyhow::{Context, Result};
use chrono::{Local, NaiveDate};
use clap::{Parser, Subcommand};
use dg_core::engine::summarize_day;
use dg_core::{CoreEngine, DailySummary, RulesConfig, SystemSignal, UtcMs};
use dg_runtime::Runtime;
use dg_storage::Storage;
use dg_win::{now_utc_and_mono, WinCollector};
use std::fs;
use std::path::{Path, PathBuf};
use tokio::sync::mpsc;
use tracing::info;
use tracing_subscriber::EnvFilter;

const DEFAULT_RULES_TOML: &str = include_str!("../../../configs/rules.toml");

#[derive(Debug, Parser)]
#[command(
    name = "dg-cli",
    version,
    about = "DriftGuard Stage-0 headless collector & ledger CLI"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Debug, Subcommand)]
enum Commands {
    /// Run the Stage-0 headless Windows collector until Ctrl+C.
    Run {
        #[arg(long, default_value = "data/driftguard-stage0.db")]
        db: PathBuf,
        #[arg(long, default_value = "configs/rules.toml")]
        rules: PathBuf,
    },
    /// Print the daily summary for a local date (defaults to today).
    Summary {
        #[arg(long, default_value = "data/driftguard-stage0.db")]
        db: PathBuf,
        #[arg(long)]
        date: Option<String>,
    },
    /// Export redacted segments as JSONL for offline replay and evaluation.
    ExportRedacted {
        #[arg(long, default_value = "data/driftguard-stage0.db")]
        db: PathBuf,
        #[arg(long)]
        out: PathBuf,
    },
}

#[tokio::main]
async fn main() -> Result<()> {
    init_tracing();
    let cli = Cli::parse();

    match cli.command {
        Commands::Run { db, rules } => cmd_run(&db, &rules).await,
        Commands::Summary { db, date } => cmd_summary(&db, date.as_deref()),
        Commands::ExportRedacted { db, out } => cmd_export_redacted(&db, &out),
    }
}

fn init_tracing() {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .init();
}

fn load_rules(path: &Path) -> Result<RulesConfig> {
    let toml_text = if path.exists() {
        fs::read_to_string(path)
            .with_context(|| format!("failed to read rules file: {}", path.display()))?
    } else {
        DEFAULT_RULES_TOML.to_string()
    };
    RulesConfig::from_toml_str(&toml_text).context("failed to parse rules config")
}

async fn cmd_run(db_path: &Path, rules_path: &Path) -> Result<()> {
    let rules = load_rules(rules_path)?;
    let storage = Storage::open(db_path)
        .with_context(|| format!("failed to open database: {}", db_path.display()))?;
    let engine = CoreEngine::new(rules);

    let (tx, rx) = mpsc::channel::<SystemSignal>(256);
    let collector = WinCollector::start(tx.clone()).context("failed to start WinCollector")?;

    let shutdown_tx = tx.clone();
    tokio::spawn(async move {
        if tokio::signal::ctrl_c().await.is_ok() {
            let (utc_ms, mono_ms) = now_utc_and_mono();
            let _ = shutdown_tx
                .send(SystemSignal::Shutdown { utc_ms, mono_ms })
                .await;
        }
    });

    info!(db = %db_path.display(), "Stage-0 collector running (press Ctrl+C to stop)");
    let runtime_res = Runtime::new(engine, storage).run(rx).await;
    collector.shutdown();
    runtime_res.context("runtime exited with error")
}

fn cmd_summary(db_path: &Path, date_str: Option<&str>) -> Result<()> {
    let storage = Storage::open(db_path)
        .with_context(|| format!("failed to open database: {}", db_path.display()))?;

    let now_local = Local::now();
    let offset_secs = now_local.offset().local_minus_utc();
    let date = match date_str {
        Some(s) => NaiveDate::parse_from_str(s, "%Y-%m-%d")
            .with_context(|| format!("invalid date '{s}', expected YYYY-MM-DD"))?,
        None => now_local.date_naive(),
    };

    let (day_start, day_end) =
        UtcMs::local_day_bounds(date, offset_secs).context("failed to compute local day bounds")?;
    let segments = storage.query_segments_between(day_start, day_end)?;
    let summary = summarize_day(&segments, date, offset_secs).context("failed to summarize day")?;

    print_summary(&summary);
    Ok(())
}

fn cmd_export_redacted(db_path: &Path, out_path: &Path) -> Result<()> {
    let storage = Storage::open(db_path)
        .with_context(|| format!("failed to open database: {}", db_path.display()))?;
    let count = storage.export_redacted_jsonl(out_path)?;
    print_export_done(count, out_path);
    Ok(())
}

fn format_duration(ms: u64) -> String {
    let total_secs = ms / 1000;
    let hours = total_secs / 3600;
    let mins = (total_secs % 3600) / 60;
    let secs = total_secs % 60;
    if hours > 0 {
        format!("{hours}h {mins:02}m {secs:02}s")
    } else if mins > 0 {
        format!("{mins}m {secs:02}s")
    } else {
        format!("{secs}s")
    }
}

#[allow(clippy::print_stdout)]
fn print_summary(summary: &DailySummary) {
    println!("=== DriftGuard Daily Summary ({}) ===", summary.date);
    println!("Total PC time      : {}", format_duration(summary.total_ms));
    println!(
        "Identified (rules) : {}",
        format_duration(summary.identified_ms)
    );
    let unid_pct = if summary.total_ms > 0 {
        (summary.unidentified_ms as f64 / summary.total_ms as f64) * 100.0
    } else {
        0.0
    };
    println!(
        "Unidentified       : {} ({unid_pct:.1}%)",
        format_duration(summary.unidentified_ms)
    );
    println!(
        "Blacklisted (time) : {}",
        format_duration(summary.blacklisted_ms)
    );
    println!(
        "Possible idle      : {}",
        format_duration(summary.possible_idle_ms)
    );

    if !summary.by_category.is_empty() {
        println!("\n-- By Category --");
        for (cat, ms) in &summary.by_category {
            println!("  {cat:<24} {}", format_duration(*ms));
        }
    }

    if !summary.by_process.is_empty() {
        println!("\n-- Top Processes --");
        let mut procs: Vec<_> = summary.by_process.iter().collect();
        procs.sort_by(|a, b| b.1.cmp(a.1));
        for (proc_name, ms) in procs.into_iter().take(10) {
            println!("  {proc_name:<24} {}", format_duration(*ms));
        }
    }
}

#[allow(clippy::print_stdout)]
fn print_export_done(count: usize, out_path: &Path) {
    println!(
        "Exported {count} redacted segments to {}",
        out_path.display()
    );
}
