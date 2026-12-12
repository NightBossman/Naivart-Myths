// Moduł przechowuje osady i ustawienia obok przenośnego programu.
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{self, Write};
use std::path::PathBuf;

#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq)]
pub struct Mix {
    master: u8,
    music: u8,
    effects: u8,
    muted: bool,
}

impl Default for Mix {
    fn default() -> Self {
        serde_json::from_str(include_str!("../../src/audio/mix.json"))
            .expect("Błędna konfiguracja dźwięku")
    }
}

impl Mix {
    fn valid(self) -> bool {
        self.master <= 100 && self.music <= 100 && self.effects <= 100
    }
}

#[derive(Clone, Copy, Default, Serialize, Deserialize, Debug, PartialEq)]
pub struct Settings {
    pub fullscreen: bool,
    pub reduced: bool,
    #[serde(default)]
    pub rtss: bool,
    #[serde(default)]
    pub audio: Mix,
}

#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq)]
pub struct Progress {
    stock: [u32; 4],
    levels: [u8; 15],
}

impl Default for Progress {
    fn default() -> Self {
        Self {
            stock: [80, 60, 40, 100],
            levels: [1; 15],
        }
    }
}

impl Progress {
    fn valid(&self) -> bool {
        self.levels.iter().all(|level| (1..=3).contains(level))
    }
}

#[derive(Clone, Default, Serialize, Deserialize, Debug, PartialEq)]
pub struct Profile {
    pub settings: Settings,
    pub villages: [Option<String>; 3],
    #[serde(default)]
    pub progress: [Progress; 3],
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Failure {
    Read,
    Write,
    Name,
    Slot,
    Display,
}

#[derive(Serialize, Deserialize)]
struct Save {
    version: u8,
    profile: Profile,
}

pub struct Store {
    path: PathBuf,
    pub profile: Profile,
}

fn valid_name(name: &str) -> bool {
    (1..=24).contains(&name.encode_utf16().count())
        && name.trim() == name
        && name.chars().any(char::is_alphanumeric)
        && name
            .chars()
            .all(|c| c.is_alphanumeric() || " -’'".contains(c))
}

impl Store {
    pub fn open(path: PathBuf) -> Result<Self, Failure> {
        let profile = match fs::read(&path) {
            Ok(bytes) => {
                let save: Save = serde_json::from_slice(&bytes).map_err(|_| Failure::Read)?;
                if save.version != 1
                    || !save.profile.settings.audio.valid()
                    || !save.profile.progress.iter().all(Progress::valid)
                    || !save
                        .profile
                        .villages
                        .iter()
                        .flatten()
                        .all(|n| valid_name(n))
                {
                    return Err(Failure::Read);
                }
                save.profile
            }
            Err(err) if err.kind() == io::ErrorKind::NotFound => Profile::default(),
            Err(_) => return Err(Failure::Read),
        };
        Ok(Self { path, profile })
    }

    fn persist(&mut self, profile: Profile) -> Result<Profile, Failure> {
        let save = Save {
            version: 1,
            profile,
        };
        let temp = self.path.with_extension("json.tmp");
        let write = || -> io::Result<()> {
            let mut file = fs::File::options()
                .create(true)
                .write(true)
                .truncate(false)
                .open(&temp)?;
            file.try_lock()?;
            if Self::open(self.path.clone()).map(|store| store.profile) != Ok(self.profile.clone())
            {
                return Err(io::Error::other("Zapis uległ zmianie"));
            }
            file.set_len(0)?;
            file.write_all(&serde_json::to_vec(&save)?)?;
            file.sync_all()?;
            fs::rename(&temp, &self.path)
        };
        write().map_err(|_| Failure::Write)?;
        self.profile = save.profile;
        Ok(self.profile.clone())
    }

    pub fn found(
        &mut self,
        slot: usize,
        name: &str,
        previous: Option<String>,
    ) -> Result<Profile, Failure> {
        let name = name.trim();
        if !valid_name(name) {
            return Err(Failure::Name);
        }
        let mut next = self.profile.clone();
        let entry = next.villages.get_mut(slot).ok_or(Failure::Slot)?;
        if *entry != previous {
            return Err(Failure::Slot);
        }
        *entry = Some(name.to_string());
        next.progress[slot] = Progress::default();
        self.persist(next)
    }

    pub fn save_progress(&mut self, slot: usize, progress: Progress) -> Result<Profile, Failure> {
        let mut next = self.profile.clone();
        if !matches!(next.villages.get(slot), Some(Some(_))) {
            return Err(Failure::Slot);
        }
        if !progress.valid() {
            return Err(Failure::Write);
        }
        next.progress[slot] = progress;
        self.persist(next)
    }

    pub fn configure(&mut self, settings: Settings) -> Result<Profile, Failure> {
        if !settings.audio.valid() {
            return Err(Failure::Write);
        }
        self.persist(Profile {
            settings,
            ..self.profile.clone()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn path(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!("naivart-{}-{label}.json", std::process::id()))
    }

    #[test]
    fn villages_and_settings_survive_reopening() {
        let file = path("save");
        let mut store = Store::open(file.clone()).unwrap();
        store.found(2, "  Łąka  ", None).unwrap();
        let settings = Settings {
            fullscreen: true,
            reduced: false,
            rtss: true,
            audio: Mix {
                master: 42,
                music: 0,
                effects: 100,
                muted: true,
            },
        };
        store.configure(settings).unwrap();
        store.found(0, "Rzym", None).unwrap();
        assert_eq!(store.found(2, "Las", None), Err(Failure::Slot));
        assert_eq!(
            Store::open(file.clone()).unwrap().profile,
            Profile {
                settings,
                villages: [Some("Rzym".into()), None, Some("Łąka".into())],
                ..Profile::default()
            }
        );
        store.found(2, "Las", Some("Łąka".into())).unwrap();
        assert_eq!(
            Store::open(file.clone()).unwrap().profile.villages[2].as_deref(),
            Some("Las")
        );
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn progress_is_local_to_a_slot_and_resets_on_replacement() {
        let file = path("progress");
        let mut store = Store::open(file.clone()).unwrap();
        let mut progress = Progress::default();
        progress.levels[14] = 2;
        progress.stock[3] += 10;
        assert_eq!(store.save_progress(1, progress), Err(Failure::Slot));
        store.found(1, "Las", None).unwrap();
        store.save_progress(1, progress).unwrap();
        store.found(0, "Las", None).unwrap();
        let mut invalid = progress;
        invalid.levels[0] = 0;
        assert_eq!(store.save_progress(1, invalid), Err(Failure::Write));
        let mut store = Store::open(file.clone()).unwrap();
        assert_eq!(store.profile.progress[0], Progress::default());
        assert_eq!(store.profile.progress[1], progress);
        store.found(1, "Las", Some("Las".into())).unwrap();
        assert_eq!(store.profile.progress[1], Progress::default());
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn old_saves_gain_sound_settings_without_losing_villages() {
        let file = path("legacy");
        let data = br#"{"version":1,"profile":{"settings":{"fullscreen":true,"reduced":true},"villages":["Las",null,null]}}"#;
        fs::write(&file, data).unwrap();
        let mut store = Store::open(file.clone()).unwrap();
        let mut settings = store.profile.settings;
        assert!(settings.fullscreen && settings.reduced);
        assert!(!settings.rtss);
        assert_eq!(settings.audio, Mix::default());
        settings.audio.music = 101;
        assert_eq!(store.configure(settings), Err(Failure::Write));
        assert_eq!(fs::read(&file).unwrap(), data);
        settings.audio.music = 0;
        store.configure(settings).unwrap();
        let profile = Store::open(file.clone()).unwrap().profile;
        assert_eq!(profile.settings, settings);
        assert_eq!(profile.villages[0].as_deref(), Some("Las"));
        assert_eq!(profile.progress[0], Progress::default());
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn rejects_invalid_data_and_does_not_commit_a_failed_write() {
        let mut store = Store::open(path("absent").join("game.json")).unwrap();
        for name in [" ", "---", "a\nb", "<img>", "1234567890123456789012345"] {
            assert_eq!(store.found(0, name, None), Err(Failure::Name));
        }
        assert_eq!(store.found(3, "Las", None), Err(Failure::Slot));
        assert_eq!(store.found(0, "Las", None), Err(Failure::Write));
        assert_eq!(store.profile, Profile::default());
    }

    #[test]
    fn protects_unknown_and_corrupt_saves() {
        let file = path("invalid");
        let future = Save {
            version: 2,
            profile: Profile::default(),
        };
        for data in [vec![0], serde_json::to_vec(&future).unwrap()] {
            fs::write(&file, &data).unwrap();
            assert!(matches!(Store::open(file.clone()), Err(Failure::Read)));
            assert_eq!(fs::read(&file).unwrap(), data);
        }
        fs::remove_file(file).unwrap();
    }
}
