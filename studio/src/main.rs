//! Noodlefish Studio - grafische Huelle fuer Systemcheck, Modelldownload und
//! Serverstart.
//!
//! Die App startet die Python-Server des Projekts und installiert deren
//! Abhaengigkeiten. Sie ersetzt die PowerShell-Skripte (setup.ps1,
//! install-models.ps1, start.ps1, start-all.ps1) und laeuft dadurch unter
//! Windows und Linux gleich.
//!
//! Die Konfiguration bleibt `ytlt.config.json` im Projektordner, damit die
//! Erweiterung und die alten Skripte dieselbe Datei weiterverwenden koennen.

mod config;
mod install;
mod probe;
mod runner;
mod servers;
mod ui;

fn main() -> eframe::Result<()> {
    // Kopfmodus: `noodlefish-studio --check` gibt den Systemcheck auf der
    // Konsole aus, ohne Fenster (nuetzlich fuer Fehlersuche und Server).
    if std::env::args().any(|arg| arg == "--check") {
        print_check();
        return Ok(());
    }

    let options = eframe::NativeOptions {
        viewport: eframe::egui::ViewportBuilder::default()
            .with_inner_size([1000.0, 760.0])
            .with_min_inner_size([820.0, 620.0])
            .with_title("Noodlefish Studio"),
        ..Default::default()
    };

    eframe::run_native(
        "Noodlefish Studio",
        options,
        Box::new(|cc| Ok(Box::new(ui::Studio::new(cc)))),
    )
}

fn print_check() {
    let Some(root) = config::find_root() else {
        println!("Projektordner nicht gefunden (server/download_models.py fehlt).");
        return;
    };
    let config = config::Config::load(&root);
    let status = probe::probe(&root, &config);
    println!("Projekt:   {}", root.display());
    match &status.python {
        Some(python) => println!("Python:    {} ({})", python.version, python.command_line()),
        None => println!("Python:    nicht gefunden"),
    }
    println!("GPU:       {}", status.gpu.label());
    println!(
        "PyTorch:   {} ({})",
        if status.venv_mt.torch.is_empty() {
            "nicht installiert"
        } else {
            status.venv_mt.torch.as_str()
        },
        if status.venv_mt.torch_cuda {
            "GPU bereit"
        } else {
            "CPU"
        }
    );
    println!(
        "Modelle:   Text={} Qwen={} Whisper={} (in {})",
        status.models.text, status.models.qwen, status.models.whisper, config.models_dir
    );
    println!(
        "Ports:     8766={} 8765={}",
        if status.port_mt { "belegt" } else { "frei" },
        if status.port_stt { "belegt" } else { "frei" }
    );
    if let Some(health) = &status.health_mt {
        println!(
            "NMT:       {}",
            probe::json_field(health, "model").unwrap_or_else(|| "-".to_string())
        );
    }
    if let Some(health) = &status.health_stt {
        println!(
            "STT:       {}",
            probe::json_field(health, "model").unwrap_or_else(|| "-".to_string())
        );
    }
}
