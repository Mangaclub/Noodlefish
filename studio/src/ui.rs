//! Fenster, Bedienung und Logausgabe.

use std::path::PathBuf;
use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};

use eframe::egui;

use crate::config::{Config, Device, SttBackend};
use crate::install::{self, Plan};
use crate::probe::{self, Status};
use crate::runner::Line;
use crate::servers::{self, Running};

const MT_PORT: u16 = 8766;
const STT_PORT: u16 = 8765;

#[derive(Clone, PartialEq, Eq)]
enum SpeechPick {
    Qwen17,
    Qwen06,
    Whisper,
    None,
}

impl SpeechPick {
    fn label(&self) -> &'static str {
        match self {
            SpeechPick::Qwen17 => "Qwen3-ASR-1.7B",
            SpeechPick::Qwen06 => "Qwen3-ASR-0.6B",
            SpeechPick::Whisper => "faster-whisper large-v3-turbo",
            SpeechPick::None => "nicht laden",
        }
    }
}

pub struct Studio {
    root: Option<PathBuf>,
    root_note: String,
    config: Config,
    status: Status,
    load_text: bool,
    speech: SpeechPick,
    log: Vec<String>,
    log_rx: Option<Receiver<Line>>,
    probe_rx: Option<Receiver<Status>>,
    busy: Option<String>,
    running: Option<Running>,
    start_health: Option<Instant>,
    probed: bool,
    translate: bool,
    subtitles: bool,
}

impl Studio {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        cc.egui_ctx.set_visuals(egui::Visuals::dark());

        let (root, root_note) = match crate::config::find_root() {
            Some(dir) => (Some(dir), String::new()),
            None => (
                None,
                "Projektordner nicht gefunden: bitte die App aus dem Noodlefish-Ordner starten."
                    .to_string(),
            ),
        };

        let config = root
            .as_ref()
            .map(|dir| Config::load(dir))
            .unwrap_or_default();

        let mut studio = Studio {
            root,
            root_note,
            config,
            status: Status::default(),
            load_text: true,
            speech: SpeechPick::Qwen17,
            log: Vec::new(),
            log_rx: None,
            probe_rx: None,
            busy: None,
            running: None,
            start_health: None,
            probed: false,
            translate: true,
            subtitles: true,
        };
        studio.log_line("Noodlefish Studio bereit.");
        studio.refresh();
        studio
    }

    fn log_line(&mut self, text: impl Into<String>) {
        self.log.push(text.into());
        if self.log.len() > 4000 {
            self.log.drain(0..1000);
        }
    }

    fn refresh(&mut self) {
        let (Some(root), Some(_)) = (self.root.clone(), Some(())) else {
            return;
        };
        let config = self.config.clone();
        let (tx, rx) = channel();
        std::thread::spawn(move || {
            let status = probe::probe(&root, &config);
            let _ = tx.send(status);
        });
        self.probe_rx = Some(rx);
    }

    fn save(&mut self) {
        if let Some(root) = &self.root {
            if let Err(err) = self.config.save(root) {
                self.log_line(format!("Konfiguration nicht speicherbar: {err}"));
            }
        }
    }

    fn plan(&self) -> Plan {
        let text = if self.load_text && !self.config.mt_model.trim().is_empty() {
            Some(self.config.mt_model.trim().to_string())
        } else {
            None
        };
        let (qwen, whisper) = match self.speech {
            SpeechPick::Qwen17 => (Some("Qwen/Qwen3-ASR-1.7B".to_string()), None),
            SpeechPick::Qwen06 => (Some("Qwen/Qwen3-ASR-0.6B".to_string()), None),
            SpeechPick::Whisper => (None, Some("large-v3-turbo".to_string())),
            SpeechPick::None => (None, None),
        };
        Plan {
            text,
            qwen,
            whisper,
        }
    }

    fn apply_preset(&mut self, text: &str, speech: SpeechPick) {
        self.config.mt_model = text.to_string();
        self.load_text = true;
        match &speech {
            SpeechPick::Qwen17 => self.config.qwen_model = "Qwen/Qwen3-ASR-1.7B".to_string(),
            SpeechPick::Qwen06 => self.config.qwen_model = "Qwen/Qwen3-ASR-0.6B".to_string(),
            _ => {}
        }
        self.speech = speech;
        self.save();
    }

    fn run_install(&mut self, deps: bool) {
        let (Some(root), Some(python)) = (self.root.clone(), self.status.python.clone()) else {
            self.log_line("Kein Python 3 gefunden – bitte zuerst Python installieren.");
            return;
        };
        let config = self.config.clone();
        let plan = self.plan();
        if plan.text.is_none() && plan.qwen.is_none() && plan.whisper.is_none() && !deps {
            self.log_line("Nichts ausgewählt – bitte ein Modell wählen.");
            return;
        }
        self.log_line(format!("Start: {}", plan.summary()));
        self.busy = Some(if deps {
            "Installation läuft".to_string()
        } else {
            "Download läuft".to_string()
        });

        let (tx, rx) = channel();
        self.log_rx = Some(rx);
        let gpu = self.status.gpu.clone();
        std::thread::spawn(move || {
            let result = install::install(&root, &config, &plan, deps, &python, &gpu, &tx);
            let _ = tx.send(Line::Finished(result));
        });
    }

    fn start_servers(&mut self) {
        let Some(root) = self.root.clone() else {
            return;
        };
        match servers::start(&root, &self.config, self.translate, self.subtitles) {
            Ok(running) => {
                self.log_line("Server gestartet.");
                self.running = Some(running);
                self.start_health = Some(Instant::now());
                self.refresh();
            }
            Err(err) => {
                self.log_line(format!("Start fehlgeschlagen: {err}"));
            }
        }
    }

    fn stop_servers(&mut self) {
        if let Some(mut running) = self.running.take() {
            servers::stop(&mut running);
            self.log_line("Server beendet.");
        }
        self.start_health = None;
        self.refresh();
    }

    fn open_url(url: &str) {
        let (program, args): (&str, Vec<&str>) = if cfg!(windows) {
            ("explorer", vec![url])
        } else if cfg!(target_os = "macos") {
            ("open", vec![url])
        } else {
            ("xdg-open", vec![url])
        };
        let _ = std::process::Command::new(program).args(args).spawn();
    }
}

fn chip(ui: &mut egui::Ui, ok: bool, text: &str) {
    let color = if ok {
        egui::Color32::from_rgb(76, 175, 80)
    } else {
        egui::Color32::from_rgb(158, 158, 158)
    };
    ui.label(egui::RichText::new(text).color(color));
}

impl eframe::App for Studio {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        if let Some(rx) = &self.log_rx {
            let mut finished = None;
            while let Ok(line) = rx.try_recv() {
                match line {
                    Line::Text(text) => self.log.push(text),
                    Line::Finished(result) => finished = Some(result),
                }
            }
            if let Some(result) = finished {
                match result {
                    Ok(()) => self.log_line("Fertig."),
                    Err(err) => self.log_line(format!("Abgebrochen: {err}")),
                }
                self.busy = None;
                self.log_rx = None;
                self.refresh();
            }
        }

        if let Some(rx) = &self.probe_rx {
            if let Ok(status) = rx.try_recv() {
                self.status = status;
                self.probe_rx = None;
                self.probed = true;
            }
        }

        if self.running.is_some() {
            if let Some(since) = self.start_health {
                if since.elapsed() >= Duration::from_secs(120) {
                    self.start_health = None;
                }
            }
        }

        if self.busy.is_some() || self.probe_rx.is_some() || self.start_health.is_some() {
            ui.ctx().request_repaint_after(Duration::from_millis(300));
        }

        egui::Panel::bottom("log")
            .resizable(true)
            .default_size(220.0)
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    ui.heading("Log");
                    if ui.button("Leeren").clicked() {
                        self.log.clear();
                    }
                    if let Some(label) = &self.busy {
                        ui.spinner();
                        ui.label(egui::RichText::new(label).italics());
                    }
                });
                egui::ScrollArea::vertical()
                    .auto_shrink([false, false])
                    .stick_to_bottom(true)
                    .show(ui, |ui| {
                        for line in &self.log {
                            ui.monospace(line);
                        }
                    });
            });

        egui::CentralPanel::default().show(ui, |ui| {
            egui::ScrollArea::vertical()
                .auto_shrink([false, false])
                .show(ui, |ui| {
                    ui.heading("Noodlefish Studio");
                    ui.label(
                        egui::RichText::new(
                            "Lokale Übersetzung für YouTube-Live-Chats: Modelle laden, Server starten, fertig.",
                        )
                        .weak(),
                    );
                    if !self.root_note.is_empty() {
                        ui.colored_label(egui::Color32::from_rgb(255, 152, 0), &self.root_note);
                    }
                    ui.add_space(8.0);

                    self.system_section(ui);
                    ui.add_space(6.0);
                    self.model_section(ui);
                    ui.add_space(6.0);
                    self.server_section(ui);
                });
        });
    }
}

impl Studio {
    fn system_section(&mut self, ui: &mut egui::Ui) {
        egui::Frame::group(ui.style()).show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.strong("System");
                if ui.button("Erneut prüfen").clicked() {
                    self.refresh();
                }
                if self.probe_rx.is_some() {
                    ui.spinner();
                }
            });

            egui::Grid::new("system_grid")
                .num_columns(2)
                .spacing([16.0, 4.0])
                .show(ui, |ui| {
                    ui.label("Projekt");
                    match &self.root {
                        Some(dir) => ui.label(dir.display().to_string()),
                        None => ui.colored_label(egui::Color32::RED, "nicht gefunden"),
                    };
                    ui.end_row();

                    ui.label("Python");
                    if !self.probed {
                        ui.label("prüfe …");
                    } else {
                        match &self.status.python {
                            Some(python) => {
                                ui.label(format!("{} ({})", python.version, python.command_line()));
                            }
                            None => {
                                ui.colored_label(
                                    egui::Color32::RED,
                                    "nicht gefunden – Python 3.11/3.12 installieren",
                                );
                            }
                        }
                    }
                    ui.end_row();

                    ui.label("GPU");
                    if self.probed {
                        ui.label(self.status.gpu.label());
                    } else {
                        ui.label("prüfe …");
                    }
                    ui.end_row();

                    ui.label("PyTorch (.venv)");
                    let mt = &self.status.venv_mt;
                    if !self.probed {
                        ui.label("prüfe …");
                    } else if mt.python.is_none() {
                        ui.label("Umgebung fehlt");
                    } else if mt.torch.is_empty() {
                        ui.label("nicht installiert");
                    } else {
                        let state = if mt.torch_cuda { "GPU bereit" } else { "CPU" };
                        ui.label(format!("{} – {}", mt.torch, state));
                    }
                    ui.end_row();

                    ui.label("Modelle");
                    if self.probed {
                        ui.horizontal(|ui| {
                            chip(ui, self.status.models.text, "Text");
                            chip(ui, self.status.models.qwen, "Qwen3-ASR");
                            chip(ui, self.status.models.whisper, "faster-whisper");
                        });
                    } else {
                        ui.label("prüfe …");
                    }
                    ui.end_row();

                    ui.label("Qwen-Umgebung");
                    let qwen = &self.status.venv_qwen;
                    if !self.probed {
                        ui.label("prüfe …");
                    } else if qwen.python.is_none() {
                        ui.label("fehlt (.venv-qwen)");
                    } else if qwen.torch.is_empty() {
                        ui.label("Pakete unvollständig");
                    } else {
                        ui.label(format!(
                            "{} – {}",
                            qwen.torch,
                            if qwen.torch_cuda { "GPU bereit" } else { "CPU" }
                        ));
                    }
                    ui.end_row();

                    ui.label("Ports");
                    if self.probed {
                        ui.horizontal(|ui| {
                            chip(ui, self.status.port_mt, "8766 (NMT)");
                            chip(ui, self.status.port_stt, "8765 (STT)");
                        });
                    } else {
                        ui.label("prüfe …");
                    }
                    ui.end_row();

                    if let Some(health) = &self.status.health_mt {
                        ui.label("NMT-Modell");
                        ui.label(
                            probe::json_field(health, "model").unwrap_or_else(|| "-".to_string()),
                        );
                        ui.end_row();
                    }
                    if let Some(health) = &self.status.health_stt {
                        ui.label("STT-Modell");
                        ui.label(
                            probe::json_field(health, "model").unwrap_or_else(|| "-".to_string()),
                        );
                        ui.end_row();
                    }
                });
        });
    }

    fn model_section(&mut self, ui: &mut egui::Ui) {
        egui::Frame::group(ui.style()).show(ui, |ui| {
            ui.strong("Modelle laden");
            ui.add_space(4.0);

            ui.horizontal_wrapped(|ui| {
                ui.label("Voreinstellung:");
                if ui.button("Standard (16 GB)").clicked() {
                    self.apply_preset("facebook/nllb-200-3.3B", SpeechPick::Qwen17);
                }
                if ui.button("Sparsam (4 GB)").clicked() {
                    self.apply_preset("facebook/nllb-200-distilled-600M", SpeechPick::Qwen06);
                }
                if ui.button("CPU-Set").clicked() {
                    self.apply_preset("facebook/nllb-200-distilled-600M", SpeechPick::Whisper);
                }
            });
            ui.add_space(6.0);

            ui.horizontal(|ui| {
                ui.checkbox(&mut self.load_text, "Text-Modell");
                ui.add(
                    egui::TextEdit::singleline(&mut self.config.mt_model)
                        .desired_width(300.0)
                        .hint_text("HF-Repo oder lokaler Pfad"),
                );
            });
            ui.horizontal_wrapped(|ui| {
                ui.label(" ");
                for (label, repo) in [
                    ("3.3B", "facebook/nllb-200-3.3B"),
                    ("1.3B", "facebook/nllb-200-1.3B"),
                    ("600M", "facebook/nllb-200-distilled-600M"),
                    ("M2M-100", "facebook/m2m100_418M"),
                ] {
                    if ui.small_button(label).clicked() {
                        self.config.mt_model = repo.to_string();
                        self.load_text = true;
                        self.save();
                    }
                }
            });

            ui.add_space(4.0);
            ui.horizontal(|ui| {
                ui.label("Sprach-Modell");
                egui::ComboBox::from_id_salt("speech")
                    .selected_text(self.speech.label())
                    .show_ui(ui, |ui| {
                        for pick in [
                            SpeechPick::Qwen17,
                            SpeechPick::Qwen06,
                            SpeechPick::Whisper,
                            SpeechPick::None,
                        ] {
                            let label = pick.label();
                            ui.selectable_value(&mut self.speech, pick, label);
                        }
                    });
            });

            ui.add_space(8.0);
            let plan = self.plan();
            ui.label(egui::RichText::new(format!("Auswahl: {}", plan.summary())).weak());
            let index = install::torch_index(self.config.device, &self.status.gpu);
            ui.label(egui::RichText::new(format!("PyTorch-Quelle: {index}")).weak());

            let idle = self.busy.is_none();
            let root_ok = self.root.is_some();
            ui.horizontal(|ui| {
                if ui
                    .add_enabled(
                        idle && root_ok,
                        egui::Button::new("Umgebungen + Modelle installieren"),
                    )
                    .clicked()
                {
                    self.run_install(true);
                }
                if ui
                    .add_enabled(idle && root_ok, egui::Button::new("Nur Modelle laden"))
                    .clicked()
                {
                    self.run_install(false);
                }
            });
            ui.label(
                egui::RichText::new(
                    "Beim ersten Mal dauert das je nach Auswahl einige Minuten und mehrere GB.",
                )
                .weak()
                .small(),
            );
        });
    }

    fn server_section(&mut self, ui: &mut egui::Ui) {
        egui::Frame::group(ui.style()).show(ui, |ui| {
            ui.strong("Server");
            ui.add_space(4.0);

            let mut changed = false;
            egui::Grid::new("server_grid")
                .num_columns(2)
                .spacing([16.0, 6.0])
                .show(ui, |ui| {
                    ui.label("Gerät");
                    egui::ComboBox::from_id_salt("device")
                        .selected_text(self.config.device.label())
                        .show_ui(ui, |ui| {
                            for device in Device::all() {
                                if ui
                                    .selectable_value(
                                        &mut self.config.device,
                                        device,
                                        device.label(),
                                    )
                                    .clicked()
                                {
                                    changed = true;
                                }
                            }
                        });
                    ui.end_row();

                    ui.label("Untertitel-Backend");
                    egui::ComboBox::from_id_salt("stt")
                        .selected_text(self.config.stt_backend.label())
                        .show_ui(ui, |ui| {
                            for backend in SttBackend::all() {
                                if ui
                                    .selectable_value(
                                        &mut self.config.stt_backend,
                                        backend,
                                        backend.label(),
                                    )
                                    .clicked()
                                {
                                    changed = true;
                                }
                            }
                        });
                    ui.end_row();

                    ui.label("Gesprochene Sprache");
                    if ui
                        .add(
                            egui::TextEdit::singleline(&mut self.config.language)
                                .desired_width(120.0)
                                .hint_text("auto"),
                        )
                        .changed()
                    {
                        changed = true;
                    }
                    ui.end_row();
                });
            if changed {
                self.save();
            }

            ui.add_space(4.0);
            ui.horizontal(|ui| {
                ui.checkbox(&mut self.translate, "Übersetzung (Port 8766)");
                ui.checkbox(&mut self.subtitles, "Untertitel (Port 8765)");
            });

            let idle = self.busy.is_none();
            let root_ok = self.root.is_some();
            ui.horizontal(|ui| {
                if ui
                    .add_enabled(
                        idle && root_ok && (self.translate || self.subtitles),
                        egui::Button::new("Server starten"),
                    )
                    .clicked()
                {
                    self.start_servers();
                }
                if ui
                    .add_enabled(self.running.is_some(), egui::Button::new("Server stoppen"))
                    .clicked()
                {
                    self.stop_servers();
                }
                if ui.button("YouTube öffnen").clicked() {
                    Studio::open_url("https://www.youtube.com/");
                }
            });

            if self.running.is_some() {
                ui.label(
                    egui::RichText::new(format!(
                        "Server laufen - NMT {} / STT {}",
                        if self.status.port_mt { "bereit" } else { "startet" },
                        if self.status.port_stt { "bereit" } else { "startet" }
                    ))
                    .color(egui::Color32::from_rgb(76, 175, 80)),
                );
            }
            ui.label(
                egui::RichText::new(format!(
                    "Erweiterung: in Firefox über about:debugging laden. Ports {MT_PORT} / {STT_PORT}."
                ))
                .weak()
                .small(),
            );
        });
    }
}
