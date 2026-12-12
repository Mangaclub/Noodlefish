//! Externe Prozesse starten und ihre Ausgabe zeilenweise einsammeln.

use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::Sender;
use std::thread;

/// Eine Zeile Ausgabe (oder eine Statusmeldung) aus einem Hintergrundlauf.
#[derive(Debug, Clone)]
pub enum Line {
    Text(String),
    /// Schritt abgeschlossen: Ok/Err mit Kurzmeldung.
    Finished(Result<(), String>),
}

pub fn send(tx: &Sender<Line>, text: impl Into<String>) {
    let _ = tx.send(Line::Text(text.into()));
}

/// Fuehrt ein Kommando aus und leitet stdout/stderr in den Kanal.
/// `Ok(())` bedeutet Exit-Code 0.
pub fn run_streamed(
    program: &str,
    args: &[String],
    cwd: Option<&std::path::Path>,
    tx: &Sender<Line>,
) -> Result<(), String> {
    send(
        tx,
        format!("$ {} {}", program, args.join(" ")),
    );

    let mut command = Command::new(program);
    command
        .args(args)
        .env("PYTHONUNBUFFERED", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .stdin(Stdio::null());
    if let Some(dir) = cwd {
        command.current_dir(dir);
    }

    #[cfg(windows)]
    {
        // Verhindert ein aufblitzendes Konsolenfenster bei jedem pip-Aufruf.
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = command
        .spawn()
        .map_err(|err| format!("{program} konnte nicht gestartet werden: {err}"))?;

    let mut readers = Vec::new();
    if let Some(out) = child.stdout.take() {
        readers.push(spawn_reader(out, tx.clone()));
    }
    if let Some(err) = child.stderr.take() {
        readers.push(spawn_reader(err, tx.clone()));
    }

    let status = child.wait();
    for reader in readers {
        let _ = reader.join();
    }

    match status {
        Ok(status) if status.success() => Ok(()),
        Ok(status) => Err(format!("Exit-Code {}", status.code().unwrap_or(-1))),
        Err(err) => Err(err.to_string()),
    }
}

fn spawn_reader<R: std::io::Read + Send + 'static>(
    stream: R,
    tx: Sender<Line>,
) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        for line in BufReader::new(stream).lines() {
            match line {
                Ok(text) => {
                    if !text.trim().is_empty() {
                        send(&tx, text);
                    }
                }
                Err(_) => break,
            }
        }
    })
}

/// Kurzlebiger Prozess, dessen Ausgabe nur als Ergebnis gebraucht wird.
pub fn capture(program: &str, args: &[String]) -> Option<String> {
    let mut command = Command::new(program);
    command.args(args).stdin(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let output = command.output().ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    Some(text)
}

/// Startet einen langlaufenden Prozess im Hintergrund (Server).
pub fn spawn_detached(program: &str, args: &[String], cwd: &std::path::Path) -> std::io::Result<Child> {
    let mut command = Command::new(program);
    command
        .args(args)
        .current_dir(cwd)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .stdin(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    command.spawn()
}
