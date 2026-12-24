use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions};
use sqlx::{Pool, Sqlite};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::State;

/// Shared state: a small pool on the same SQLite file that tauri-plugin-sql uses.
/// Used only for atomic multi-statement writes (see `db_batch`).
pub struct DbState {
    pub pool: Pool<Sqlite>,
    pub db_path: PathBuf,
    pub backups_dir: PathBuf,
}

pub async fn connect(path: &Path) -> Result<Pool<Sqlite>, sqlx::Error> {
    let opts = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(Duration::from_secs(10));
    SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(opts)
        .await
}

#[derive(Serialize)]
pub struct Paths {
    pub db_path: String,
    pub backups_dir: String,
}

#[tauri::command]
pub fn get_paths(state: State<'_, DbState>) -> Paths {
    Paths {
        db_path: state.db_path.to_string_lossy().to_string(),
        backups_dir: state.backups_dir.to_string_lossy().to_string(),
    }
}

#[derive(Deserialize)]
pub struct Stmt {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<Value>,
}

/// Runs every statement inside ONE SQLite transaction. If any statement fails,
/// everything is rolled back. Returns the last_insert_rowid after each statement.
#[tauri::command]
pub async fn db_batch(state: State<'_, DbState>, statements: Vec<Stmt>) -> Result<Vec<i64>, String> {
    let mut tx = state.pool.begin().await.map_err(|e| e.to_string())?;
    let mut ids = Vec::with_capacity(statements.len());

    for (i, st) in statements.iter().enumerate() {
        let mut q = sqlx::query(&st.sql);
        for p in &st.params {
            q = match p {
                Value::Null => q.bind(Option::<String>::None),
                Value::Bool(b) => q.bind(*b),
                Value::Number(n) => match n.as_i64() {
                    Some(i) => q.bind(i),
                    None => q.bind(n.as_f64().unwrap_or(0.0)),
                },
                Value::String(s) => q.bind(s.clone()),
                other => q.bind(other.to_string()),
            };
        }
        let res = q
            .execute(&mut *tx)
            .await
            .map_err(|e| format!("Database write failed at statement {}: {}", i + 1, e))?;
        ids.push(res.last_insert_rowid());
    }

    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(ids)
}
