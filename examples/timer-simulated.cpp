// SenseQ synthetic timing example
#define SLEEP_SECONDS 5ULL
void prepare_sleep() {
  esp_sleep_enable_timer_wakeup(SLEEP_SECONDS * 1000000ULL);
  esp_deep_sleep_start();
}
