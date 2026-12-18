CC = cc
CFLAGS = -O2 -Wall -Wextra -Werror -std=c99
TARGET = ru2en

.PHONY: all clean table test

all: $(TARGET)

$(TARGET): ru2en.c ru2en_table.h
	$(CC) $(CFLAGS) -o $(TARGET) ru2en.c

table: gen_table.py ../translations/phrases.tsv ../translations/glossary.tsv
	python3 gen_table.py

clean:
	rm -f $(TARGET) .test_dict.tsv

test: $(TARGET)
	@set -e; \
	out=$$(printf '%s\n' "ТВОЯ ЖИЗНЬ. ТВОЙ ВЫБОР." | ./$(TARGET)); \
	[ "$$out" = "YOUR LIFE. YOUR CHOICE." ] || { echo "FAIL slogan: $$out"; exit 1; }; \
	out=$$(printf '%s\n' "Редактор карт для Gravity своими руками" | ./$(TARGET)); \
	[ "$$out" = "Track Editor for Gravity DIY" ] || { echo "FAIL title: $$out"; exit 1; }; \
	out=$$(printf '%s\n' 'Check `levels.mrg` at https://wiki.gdmod.ru/История and [Редактор карт](https://example.org/карты)' | ./$(TARGET)); \
	[ "$$out" = 'Check `levels.mrg` at https://wiki.gdmod.ru/История and [Track editor](https://example.org/карты)' ] || { echo "FAIL md/url: $$out"; exit 1; }; \
	out=$$(printf '%s\n' "прошивками уровней тормозит сохраняется ошибок кнопок новых разрешений модификациями 128х128" | ./$(TARGET)); \
	[ "$$out" = "firmware levels lag save error button new resolution modification 128x128" ] || { echo "FAIL stem: $$out"; exit 1; }; \
	out=$$(printf '%s\n' "Васяня ШЕВРОН д1ггер" | ./$(TARGET)); \
	[ "$$out" = "Vasyanya SHEVRON d1gger" ] || { echo "FAIL translit: $$out"; exit 1; }; \
	printf '%s\n' 'тестовый_ключ	custom_value' 'трек	custom_track' 'новая фраза	custom phrase' > .test_dict.tsv; \
	out=$$(printf '%s\n' "тестовый_ключ трек новая фраза" | ./$(TARGET) -d .test_dict.tsv); \
	rm -f .test_dict.tsv; \
	[ "$$out" = "custom_value custom_track custom phrase" ] || { echo "FAIL -d: $$out"; exit 1; }; \
	out=$$(printf '%s\n' '```c' '// комментарий' '```' | ./$(TARGET)); \
	expected=$$(printf '%s\n' '```c' '// комментарий' '```'); \
	[ "$$out" = "$$expected" ] || { echo "FAIL fence: $$out"; exit 1; }; \
	for f in ../forums/motofan/158713.md ../forums/motofan/47682.md ../forums/dimonvideo/388949.md; do \
		./$(TARGET) "$$f" >/dev/null || exit 1; \
	done; \
	echo "ALL TESTS PASSED"
