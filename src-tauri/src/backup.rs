use crate::db::DbState;
use chrono::Local;
use rust_xlsxwriter::{Format, Workbook};
use serde::Deserialize;
use serde_json::Value;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::State;
use tauri_plugin_opener::OpenerExt;

#[derive(Deserialize)]
pub struct SheetInput {
    pub name: String,
    pub headers: Vec<String>,
    /// One per header: "money", "qty" or "text".
    pub kinds: Vec<String>,
    pub rows: Vec<Vec<Value>>,
}

#[derive(Deserialize)]
pub struct TableInput {
    pub name: String,
    pub headers: Vec<String>,
    pub rows: Vec<Vec<Value>>,
}

/// backup_YYYY-MM-DD_HH-MM.<ext>. A numeric suffix is added if that name already
/// exists, so an earlier backup (or one still open in Excel) is never overwritten.
fn unique_backup_path(dir: &Path, ext: &str) -> PathBuf {
    let stem = format!("backup_{}", Local::now().format("%Y-%m-%d_%H-%M"));
    let mut path = dir.join(format!("{stem}.{ext}"));
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{stem} ({n}).{ext}"));
        n += 1;
    }
    path
}

fn xl<T, E: std::fmt::Display>(r: Result<T, E>) -> Result<(), String> {
    r.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_excel_backup(state: State<'_, DbState>, sheets: Vec<SheetInput>) -> Result<String, String> {
    let mut wb = Workbook::new();
    let header = Format::new().set_bold();
    let money = Format::new().set_num_format("#,##0.00");
    let qty = Format::new().set_num_format("#,##0.##");

    for sheet in &sheets {
        let ws = wb.add_worksheet();
        xl(ws.set_name(&sheet.name))?;

        for (c, h) in sheet.headers.iter().enumerate() {
            xl(ws.write_string_with_format(0, c as u16, h, &header))?;
        }

        for (r, row) in sheet.rows.iter().enumerate() {
            let row_idx = (r + 1) as u32;
            for (c, v) in row.iter().enumerate() {
                let col = c as u16;
                let kind = sheet.kinds.get(c).map(String::as_str).unwrap_or("text");
                match v {
                    Value::Number(n) => {
                        let f = n.as_f64().unwrap_or(0.0);
                        match kind {
                            "money" => xl(ws.write_number_with_format(row_idx, col, f, &money))?,
                            "qty" => xl(ws.write_number_with_format(row_idx, col, f, &qty))?,
                            _ => xl(ws.write_number(row_idx, col, f))?,
                        }
                    }
                    Value::String(s) => xl(ws.write_string(row_idx, col, s))?,
                    Value::Bool(b) => xl(ws.write_boolean(row_idx, col, *b))?,
                    _ => {}
                }
            }
        }

        xl(ws.set_freeze_panes(1, 0))?;
        ws.autofit();
    }

    let path = unique_backup_path(&state.backups_dir, "xlsx");
    xl(wb.save(&path))?;
    Ok(path.to_string_lossy().to_string())
}

fn csv_field(v: &Value) -> String {
    let s = match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        other => other.to_string(),
    };
    if s.chars().any(|c| matches!(c, ',' | '"' | '\n' | '\r')) {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s
    }
}

#[tauri::command]
pub fn export_csv_backup(state: State<'_, DbState>, tables: Vec<TableInput>) -> Result<String, String> {
    let path = unique_backup_path(&state.backups_dir, "zip");
    let file = std::fs::File::create(&path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipWriter::new(file);
    let opts = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);

    for t in &tables {
        // UTF-8 with a BOM so Excel reads Urdu and other Unicode text correctly.
        let mut content = String::from("\u{feff}");
        let header_row: Vec<String> = t.headers.iter().map(|h| csv_field(&Value::String(h.clone()))).collect();
        content.push_str(&header_row.join(","));
        content.push_str("\r\n");
        for row in &t.rows {
            let line: Vec<String> = row.iter().map(csv_field).collect();
            content.push_str(&line.join(","));
            content.push_str("\r\n");
        }
        zip.start_file(format!("{}.csv", t.name), opts).map_err(|e| e.to_string())?;
        zip.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
    }
    zip.finish().map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_backups_folder(app: tauri::AppHandle, state: State<'_, DbState>) -> Result<(), String> {
    let dir = state.backups_dir.to_string_lossy().to_string();
    app.opener()
        .open_path(dir, None::<&str>)
        .map_err(|e| e.to_string())
}
