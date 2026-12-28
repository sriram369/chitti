//! Who started this program.
//!
//! It may use the saved email passwords and changes records without telling the app, so inside
//! `Chitti.app` it answers only the app itself. An agent with full access found it there and
//! started its own, which the person's screens never heard about. This stops that shortcut. It
//! does not hold back a program that sets out to pose as the app.

use std::path::{Path, PathBuf};

use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

fn bundle(program: &Path) -> Option<&Path> {
    program
        .ancestors()
        .filter(|folder| {
            folder
                .extension()
                .is_some_and(|extension| extension == "app")
        })
        .last()
}

/// The app runs from `MacOS` or `Frameworks`. Other programs it ships, which can start commands
/// for an agent, are in `Resources`.
fn trusted(own: &Path, parent: Option<&Path>) -> bool {
    let Some(contents) = bundle(own).map(|app| app.join("Contents")) else {
        return true;
    };
    parent.is_some_and(|parent| {
        ["MacOS", "Frameworks"]
            .iter()
            .any(|folder| parent.starts_with(contents.join(folder)))
    })
}

fn parent() -> Option<PathBuf> {
    let pid = Pid::from_u32(std::os::unix::process::parent_id());
    let mut system = System::new();
    system.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[pid]),
        false,
        ProcessRefreshKind::nothing().with_exe(UpdateKind::Always),
    );
    system.process(pid)?.exe()?.canonicalize().ok()
}

pub fn is_the_app() -> bool {
    std::env::current_exe()
        .and_then(|own| own.canonicalize())
        .is_ok_and(|own| trusted(&own, parent().as_deref()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inside_the_app_only_the_app_may_start_it() {
        let own =
            Path::new("/Applications/Chitti.app/Contents/Resources/resource-monitor/chitti-core");
        let asks = |parent: &str| trusted(own, Some(Path::new(parent)));
        assert!(asks("/Applications/Chitti.app/Contents/MacOS/Chitti"));
        assert!(asks(
            "/Applications/Chitti.app/Contents/Frameworks/Chitti Helper.app/Contents/MacOS/Chitti Helper"
        ));
        assert!(!asks("/bin/zsh"));
        assert!(!asks(
            "/Applications/Chitti.app/Contents/Resources/app.asar.unpacked/claude"
        ));
        assert!(!asks("/tmp/Chitti.app/Contents/MacOS/Chitti"));
        assert!(!trusted(own, None));
        assert!(trusted(Path::new("/repo/target/release/chitti-core"), None));
    }
}
