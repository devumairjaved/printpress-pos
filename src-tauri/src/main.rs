#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backup;
mod db;

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .setup(|app| {
            // Data lives in the OS app-data folder, never inside the install folder,
            // so app updates do not touch it.
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;

            // Backups go to Documents/PrintPressPOS/Backups on both Windows and macOS.
            let backups_dir = app
                .path()
                .document_dir()?
                .join("PrintPressPOS")
                .join("Backups");
            std::fs::create_dir_all(&backups_dir)?;

            let db_path = data_dir.join("printpress.db");
            let pool = tauri::async_runtime::block_on(db::connect(&db_path))?;

            app.manage(db::DbState {
                pool,
                db_path,
                backups_dir,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db::get_paths,
            db::db_batch,
            backup::export_excel_backup,
            backup::export_csv_backup,
            backup::open_backups_folder,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Print Press POS");
}
