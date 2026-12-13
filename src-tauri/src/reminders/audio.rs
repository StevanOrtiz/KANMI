use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use rodio::source::SineWave;
use rodio::Source;

/// Plays a repeating beep pattern on its own OS thread until `should_play`
/// is flipped to false (by acknowledging the reminder). Runs independently
/// of the webview/tokio runtime so it keeps going even if the window is
/// minimized or the UI thread is busy.
pub fn play_alarm_loop(should_play: Arc<AtomicBool>, volume: f32) {
    std::thread::spawn(move || {
        // `_stream` must stay alive for the sink to keep producing sound —
        // dropping it silently stops playback.
        let (_stream, stream_handle) = match rodio::OutputStream::try_default() {
            Ok(s) => s,
            Err(_) => return, // no audio device available — fail silently
        };
        let sink = match rodio::Sink::try_new(&stream_handle) {
            Ok(s) => s,
            Err(_) => return,
        };
        sink.set_volume(volume.clamp(0.0, 1.0));

        while should_play.load(Ordering::SeqCst) {
            let beep = SineWave::new(1046.5)
                .take_duration(Duration::from_millis(200))
                .amplify(0.6);
            sink.append(beep);
            std::thread::sleep(Duration::from_millis(350));
        }

        sink.stop();
    });
}
