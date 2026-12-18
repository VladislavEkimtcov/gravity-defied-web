/*
 * ru2en - suckless C99 Russian-to-English hybrid archive translator
 *
 * Pass 1: Preserve fenced code blocks, inline backticks, URLs, link targets
 * Pass 2: Longest case-insensitive phrase match (runtime -d + compiled table)
 * Pass 3: UTF-8 Russian token lookup + morphological suffix stemmer
 * Pass 4: Case-preserving Cyrillic-to-Latin transliteration fallback
 */
#include <ctype.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "ru2en_table.h"

enum { CASE_LOWER = 0, CASE_TITLE = 1, CASE_UPPER = 2 };
typedef struct { char *ru, *en; unsigned short ru_len; } DynEntry;
typedef struct { DynEntry *items; size_t len, cap; } DynList;

static DynList g_dyn_phrases, g_dyn_words;
static int g_keep_md = 1, g_keep_url = 1, g_translit = 1;

static void *xrealloc(void *ptr, size_t n) {
    void *p = realloc(ptr, n ? n : 1);
    if (!p) { fprintf(stderr, "ru2en: out of memory\n"); exit(1); }
    return p;
}

static char *xstrdup(const char *s) {
    size_t n = strlen(s) + 1;
    return memcpy(xrealloc(NULL, n), s, n);
}

static int u8cmp(const char *a, const char *b) {
    const unsigned char *ua = (const unsigned char *)a, *ub = (const unsigned char *)b;
    while (*ua && *ua == *ub) { ua++; ub++; }
    return (int)*ua - (int)*ub;
}
static int u8ncmp(const char *a, const char *b, size_t n) {
    const unsigned char *ua = (const unsigned char *)a, *ub = (const unsigned char *)b;
    for (size_t i = 0; i < n; i++)
        if (ua[i] != ub[i] || !ua[i]) return (int)ua[i] - (int)ub[i];
    return 0;
}

static size_t utf8_dec(const char *s, uint32_t *cp) {
    const unsigned char *u = (const unsigned char *)s;
    if (u[0] < 0x80) { *cp = u[0]; return u[0] ? 1 : 0; }
    if ((u[0] & 0xE0) == 0xC0 && (u[1] & 0xC0) == 0x80) {
        *cp = ((uint32_t)(u[0] & 0x1F) << 6) | (u[1] & 0x3F);
        return 2;
    }
    if ((u[0] & 0xF0) == 0xE0 && (u[1] & 0xC0) == 0x80 && (u[2] & 0xC0) == 0x80) {
        *cp = ((uint32_t)(u[0] & 0x0F) << 12) | ((uint32_t)(u[1] & 0x3F) << 6) | (u[2] & 0x3F);
        return 3;
    }
    if ((u[0] & 0xF8) == 0xF0 && (u[1] & 0xC0) == 0x80 &&
        (u[2] & 0xC0) == 0x80 && (u[3] & 0xC0) == 0x80) {
        *cp = ((uint32_t)(u[0] & 0x07) << 18) | ((uint32_t)(u[1] & 0x3F) << 12) |
              ((uint32_t)(u[2] & 0x3F) << 6) | (u[3] & 0x3F);
        return 4;
    }
    *cp = u[0];
    return 1;
}

static size_t utf8_enc(uint32_t cp, char *out) {
    if (cp < 0x80) { out[0] = (char)cp; return 1; }
    if (cp < 0x800) { out[0] = (char)(0xC0 | (cp >> 6)); out[1] = (char)(0x80 | (cp & 0x3F)); return 2; }
    out[0] = (char)(0xE0 | (cp >> 12));
    out[1] = (char)(0x80 | ((cp >> 6) & 0x3F));
    out[2] = (char)(0x80 | (cp & 0x3F));
    return 3;
}

static int cyr_is_upper(uint32_t cp) {
    return (cp >= 0x0410 && cp <= 0x042F) || cp == 0x0401 || cp == 0x0404 || cp == 0x0406 || cp == 0x0407 || cp == 0x0490;
}
static int cyr_is_lower(uint32_t cp) {
    return (cp >= 0x0430 && cp <= 0x044F) || cp == 0x0451 || cp == 0x0454 || cp == 0x0456 || cp == 0x0457 || cp == 0x0491;
}
static int cyr_is_letter(uint32_t cp) { return cyr_is_upper(cp) || cyr_is_lower(cp); }
static uint32_t cyr_tolower(uint32_t cp) {
    if (cp >= 0x0410 && cp <= 0x042F) return cp + 0x20;
    if (cp == 0x0401) return 0x0451;
    if (cp == 0x0404 || cp == 0x0406 || cp == 0x0407) return cp + 0x50;
    if (cp == 0x0490) return 0x0491;
    return cp < 0x80 ? (uint32_t)tolower((unsigned char)cp) : cp;
}

static void lower_str(const char *src, size_t len, char *dst, int yo_to_e) {
    size_t i = 0, o = 0;
    while (i < len) {
        uint32_t cp = 0;
        size_t clen = utf8_dec(src + i, &cp);
        if (!clen) break;
        cp = cyr_tolower(cp);
        if (yo_to_e && cp == 0x0451) cp = 0x0435;
        o += utf8_enc(cp, dst + o);
        i += clen;
    }
    dst[o] = '\0';
}

static int classify_case(const char *s, size_t len) {
    size_t upper = 0, lower = 0;
    int first_upper = 0, first_seen = 0;
    for (size_t i = 0; i < len; ) {
        uint32_t cp = 0;
        size_t clen = utf8_dec(s + i, &cp);
        if (!clen) break;
        if (cyr_is_letter(cp)) {
            int up = cyr_is_upper(cp);
            if (!first_seen) { first_upper = up; first_seen = 1; }
            if (up) upper++; else lower++;
        }
        i += clen;
    }
    if (!upper) return CASE_LOWER;
    if (!lower && upper > 1) return CASE_UPPER;
    return (!lower || first_upper) ? CASE_TITLE : CASE_LOWER;
}

static void emit_cased(FILE *out, const char *en, int mode) {
    if (mode == CASE_LOWER) { fputs(en, out); return; }
    if (mode == CASE_UPPER) {
        for (const char *p = en; *p; p++) fputc(toupper((unsigned char)*p), out);
        return;
    }
    int capped = 0;
    for (const char *p = en; *p; p++) {
        unsigned char c = (unsigned char)*p;
        if (!capped && isalpha(c)) { fputc(toupper(c), out); capped = 1; }
        else fputc(c, out);
    }
}

static int dyn_cmp(const void *a, const void *b) {
    return u8cmp(((const DynEntry *)a)->ru, ((const DynEntry *)b)->ru);
}
static void dyn_push(DynList *list, const char *ru, const char *en) {
    if (list->len == list->cap) {
        list->cap = list->cap ? list->cap * 2 : 64;
        list->items = xrealloc(list->items, list->cap * sizeof(DynEntry));
    }
    list->items[list->len++] = (DynEntry){xstrdup(ru), xstrdup(en), (unsigned short)strlen(ru)};
}
static int is_pure_cyr_word(const char *s) {
    for (size_t i = 0; s[i]; ) {
        uint32_t cp = 0;
        size_t clen = utf8_dec(s + i, &cp);
        if (!clen || !cyr_is_letter(cp)) return 0;
        i += clen;
    }
    return *s != '\0';
}

static int read_line_alloc(FILE *fp, char **buf, size_t *cap, size_t *out_len) {
    size_t len = 0;
    int ch;
    if (!*buf) { *cap = 256; *buf = xrealloc(NULL, *cap); }
    while ((ch = fgetc(fp)) != EOF) {
        if (len + 2 >= *cap) { *cap *= 2; *buf = xrealloc(*buf, *cap); }
        (*buf)[len++] = (char)ch;
        if (ch == '\n') break;
    }
    if (len == 0 && ch == EOF) return 0;
    (*buf)[len] = '\0';
    *out_len = len;
    return 1;
}

static void load_tsv(const char *path) {
    FILE *fp = fopen(path, "rb");
    char *line = NULL;
    size_t cap = 0, len = 0;
    if (!fp) { fprintf(stderr, "ru2en: cannot open dictionary: %s\n", path); exit(1); }
    while (read_line_alloc(fp, &line, &cap, &len)) {
        while (len > 0 && (line[len - 1] == '\n' || line[len - 1] == '\r')) line[--len] = '\0';
        if (len == 0 || line[0] == '#') continue;
        char *tab = strchr(line, '\t');
        if (!tab) continue;
        *tab = '\0';
        char *k = line, *v = tab + 1;
        while (*k == ' ') k++;
        while (*v == ' ') v++;
        size_t klen = strlen(k), vlen = strlen(v);
        while (klen > 0 && k[klen - 1] == ' ') k[--klen] = '\0';
        while (vlen > 0 && v[vlen - 1] == ' ') v[--vlen] = '\0';
        if (!klen || !vlen) continue;
        char *kl = xrealloc(NULL, klen + 1);
        lower_str(k, klen, kl, 0);
        dyn_push(is_pure_cyr_word(kl) ? &g_dyn_words : &g_dyn_phrases, kl, v);
        free(kl);
    }
    free(line);
    fclose(fp);
    if (g_dyn_phrases.len > 1) qsort(g_dyn_phrases.items, g_dyn_phrases.len, sizeof(DynEntry), dyn_cmp);
    if (g_dyn_words.len > 1) qsort(g_dyn_words.items, g_dyn_words.len, sizeof(DynEntry), dyn_cmp);
}

static const char *lookup_word_exact(const char *w) {
    for (int pass = 0; pass < 2; pass++) {
        size_t lo = 0, hi = pass ? RU2EN_WORDS_LEN : g_dyn_words.len;
        while (lo < hi) {
            size_t mid = lo + (hi - lo) / 2;
            const char *ru = pass ? RU2EN_WORDS[mid].ru : g_dyn_words.items[mid].ru;
            const char *en = pass ? RU2EN_WORDS[mid].en : g_dyn_words.items[mid].en;
            int c = u8cmp(ru, w);
            if (c == 0) return en;
            if (c < 0) lo = mid + 1; else hi = mid;
        }
    }
    return NULL;
}

static size_t cyr_char_count(const char *s, size_t len) {
    size_t cnt = 0;
    for (size_t i = 0; i < len; ) {
        uint32_t cp = 0;
        size_t clen = utf8_dec(s + i, &cp);
        if (!clen) break;
        if (cyr_is_letter(cp)) cnt++;
        i += clen;
    }
    return cnt;
}

static int ends_with(const char *s, size_t len, const char *sfx, size_t slen) {
    return len >= slen && memcmp(s + len - slen, sfx, slen) == 0;
}

static const char *try_stem_candidates(const char *stem, size_t slen, int refl) {
    static const char *const endings[] = {
        "ться", "аться", "иться", "яться", "еться",
        "", "а", "я", "о", "е", "ь", "й", "ый", "ий", "ой", "ие", "ия",
        "ть", "ать", "ить", "ять", "еть", "овать", "евать"
    };
    char cand[256];
    const char *hit;
    if (slen + 14 >= sizeof(cand)) return NULL;
    for (size_t i = refl ? 0 : 5; i < sizeof(endings) / sizeof(endings[0]); i++) {
        size_t elen = strlen(endings[i]);
        memcpy(cand, stem, slen);
        memcpy(cand + slen, endings[i], elen + 1);
        if ((hit = lookup_word_exact(cand)) != NULL) return hit;
    }
    if (slen >= 4 && (ends_with(stem, slen, "ок", 4) || ends_with(stem, slen, "ек", 4))) {
        size_t blen = slen - 4;
        if (cyr_char_count(stem, blen) >= 2) {
            memcpy(cand, stem, blen);
            memcpy(cand + blen, "ка", 5);
            if ((hit = lookup_word_exact(cand)) != NULL) return hit;
            memcpy(cand + blen, "йка", 7);
            if ((hit = lookup_word_exact(cand)) != NULL) return hit;
        }
    }
    if (slen >= 4 && ends_with(stem, slen, "н", 2)) {
        memcpy(cand, stem, slen - 2);
        memcpy(cand + slen - 2, "ень", 7);
        if ((hit = lookup_word_exact(cand)) != NULL) return hit;
    }
    return NULL;
}

static const char *lookup_word_stem(const char *w, size_t wlen) {
    static const char *const suffixes[] = {
        "оваться", "ировать", "ениями", "аниями", "остями",
        "аться", "яться", "иться", "еться", "ение", "ание", "ость",
        "анный", "анная", "анное", "анные", "анных", "енный", "енная", "енное", "енные", "енных",
        "ющего", "ющей", "ющий", "ющая", "ющее", "ющие", "ющих",
        "ащий", "ящий", "иями", "иям", "иях", "ого", "его", "ому", "ему", "ыми", "ими",
        "уете", "уешь", "уйте", "ать", "ять", "ить", "еть", "уть", "оть",
        "ает", "яет", "иет", "ует", "уем", "уют", "ете", "ите", "ают", "яют",
        "ями", "ами", "ено", "ано", "уй", "ал", "ял", "ил", "ел", "ул", "ла", "ло", "ли",
        "ют", "ут", "ят", "ат", "ет", "ит", "ем", "им", "ешь", "ишь", "ны", "на", "но",
        "ая", "яя", "ое", "ее", "ые", "ие", "ый", "ий", "ой", "ую", "юю", "ых", "их",
        "ов", "ев", "ей", "ям", "ам", "ом", "ем", "ах", "ях", "ою", "ею",
        "ии", "ия", "ие", "ию", "ь", "й", "а", "я", "о", "е", "у", "ю", "ы", "и"
    };
    const char *hit = lookup_word_exact(w);
    if (hit) return hit;
    char buf[256];
    if (wlen >= sizeof(buf)) return NULL;
    memcpy(buf, w, wlen + 1);
    int refl = 0;
    if (wlen >= 8 && (ends_with(buf, wlen, "ся", 4) || ends_with(buf, wlen, "сь", 4))) {
        buf[wlen - 4] = '\0';
        wlen -= 4;
        refl = 1;
        if ((hit = try_stem_candidates(buf, wlen, refl)) != NULL) return hit;
    }
    if (cyr_char_count(buf, wlen) < 4) return NULL;
    if ((hit = try_stem_candidates(buf, wlen, refl)) != NULL) return hit;
    for (size_t i = 0; i < sizeof(suffixes) / sizeof(suffixes[0]); i++) {
        size_t slen = strlen(suffixes[i]);
        if (wlen <= slen || !ends_with(buf, wlen, suffixes[i], slen)) continue;
        size_t stem_len = wlen - slen;
        if (cyr_char_count(buf, stem_len) < (slen <= 2 ? 3u : 2u)) continue;
        if ((hit = try_stem_candidates(buf, stem_len, refl)) != NULL) return hit;
    }
    return NULL;
}

static const char *lookup_word(const char *orig, size_t len) {
    char low[256];
    if (len >= sizeof(low)) return NULL;
    lower_str(orig, len, low, 0);
    const char *hit = lookup_word_stem(low, len);
    if (hit) return hit;
    lower_str(orig, len, low, 1);
    return lookup_word_stem(low, len);
}

static int is_camel_split(const char *s, size_t pos, size_t len) {
    if (pos == 0 || pos >= len) return 0;
    uint32_t cur = 0, pcp = 0;
    if (!utf8_dec(s + pos, &cur) || !cyr_is_upper(cur)) return 0;
    size_t prev = pos - 1;
    while (prev > 0 && (((unsigned char)s[prev]) & 0xC0) == 0x80) prev--;
    utf8_dec(s + prev, &pcp);
    return cyr_is_lower(pcp) || (pcp < 0x80 && isalnum((unsigned char)pcp));
}

static int valid_left_boundary(const char *orig, size_t i, size_t len) {
    if (i == 0) return 1;
    unsigned char prevb = (unsigned char)orig[i - 1], curb = (unsigned char)orig[i];
    if (prevb < 0x80 && !isalnum(prevb)) return 1;
    if (prevb < 0x80 && curb < 0x80) return 0;
    return is_camel_split(orig, i, len);
}

static int valid_right_boundary(const char *orig, size_t end, size_t len, const char *key, size_t klen) {
    if (end >= len) return 1;
    if (klen > 0 && (unsigned char)key[klen - 1] < 0x80 && !isalnum((unsigned char)key[klen - 1])) return 1;
    unsigned char nextb = (unsigned char)orig[end];
    if (nextb < 0x80) return !isalnum(nextb) || (unsigned char)orig[end - 1] >= 0x80;
    return is_camel_split(orig, end, len);
}

static void match_phrase_table(const char *orig, const char *low, size_t i, size_t len,
                               int is_dyn, size_t *best_len, const char **best_en) {
    uint32_t tmp = 0;
    size_t fc = utf8_dec(low + i, &tmp);
    if (!fc) fc = 1;
    size_t arr_len = is_dyn ? g_dyn_phrases.len : RU2EN_PHRASES_LEN, lo = 0, hi = arr_len;
    while (lo < hi) {
        size_t mid = lo + (hi - lo) / 2;
        const char *ru = is_dyn ? g_dyn_phrases.items[mid].ru : RU2EN_PHRASES[mid].ru;
        if (u8ncmp(ru, low + i, fc) < 0) lo = mid + 1; else hi = mid;
    }
    for (size_t k = lo; k < arr_len; k++) {
        const char *ru = is_dyn ? g_dyn_phrases.items[k].ru : RU2EN_PHRASES[k].ru;
        const char *en = is_dyn ? g_dyn_phrases.items[k].en : RU2EN_PHRASES[k].en;
        unsigned short rlen = is_dyn ? g_dyn_phrases.items[k].ru_len : RU2EN_PHRASES[k].ru_len;
        if (u8ncmp(ru, low + i, fc) != 0) break;
        if (i + rlen <= len && memcmp(low + i, ru, rlen) == 0 &&
            valid_right_boundary(orig, i + rlen, len, ru, rlen) && rlen > *best_len) {
            *best_len = rlen;
            *best_en = en;
        }
    }
}

static size_t match_phrase(const char *orig, const char *low, const char *low_e,
                           size_t i, size_t len, const char **out_en) {
    size_t best_len = 0;
    const char *best_en = NULL;
    if (!valid_left_boundary(orig, i, len)) return 0;
    if (g_dyn_phrases.len > 0) match_phrase_table(orig, low, i, len, 1, &best_len, &best_en);
    match_phrase_table(orig, low, i, len, 0, &best_len, &best_en);
    if (!best_len) {
        if (g_dyn_phrases.len > 0) match_phrase_table(orig, low_e, i, len, 1, &best_len, &best_en);
        match_phrase_table(orig, low_e, i, len, 0, &best_len, &best_en);
    }
    *out_en = best_en;
    return best_len;
}

static const char *translit_cp(uint32_t cp) {
    switch (cp) {
    case 0x0430: return "a";   case 0x0431: return "b";  case 0x0432: return "v";  case 0x0433: return "g";
    case 0x0434: return "d";   case 0x0435: return "e";  case 0x0451: return "yo"; case 0x0436: return "zh";
    case 0x0437: return "z";   case 0x0438: return "i";  case 0x0439: return "y";  case 0x043A: return "k";
    case 0x043B: return "l";   case 0x043C: return "m";  case 0x043D: return "n";  case 0x043E: return "o";
    case 0x043F: return "p";   case 0x0440: return "r";  case 0x0441: return "s";  case 0x0442: return "t";
    case 0x0443: return "u";   case 0x0444: return "f";  case 0x0445: return "kh"; case 0x0446: return "ts";
    case 0x0447: return "ch";  case 0x0448: return "sh"; case 0x0449: return "shch";
    case 0x044A: return "";    case 0x044B: return "y";  case 0x044C: return "";   case 0x044D: return "e";
    case 0x044E: return "yu";  case 0x044F: return "ya"; case 0x0454: return "ye"; case 0x0456: return "i";
    case 0x0457: return "yi";  case 0x0491: return "g";  default: return NULL;
    }
}

static void emit_fallback(FILE *out, const char *s, size_t len) {
    if (!g_translit) { fwrite(s, 1, len, out); return; }
    int mode = classify_case(s, len);
    for (size_t i = 0; i < len; ) {
        uint32_t cp = 0;
        size_t clen = utf8_dec(s + i, &cp);
        if (!clen) break;
        const char *lat = translit_cp(cyr_tolower(cp));
        if (!lat) fwrite(s + i, 1, clen, out);
        else if (mode == CASE_UPPER) for (const char *p = lat; *p; p++) fputc(toupper((unsigned char)*p), out);
        else if (cyr_is_upper(cp) && lat[0]) { fputc(toupper((unsigned char)lat[0]), out); fputs(lat + 1, out); }
        else fputs(lat, out);
        i += clen;
    }
}

static size_t url_span(const char *s, size_t i, size_t len) {
    int ok = (i + 7 <= len && memcmp(s + i, "http://", 7) == 0) ||
             (i + 8 <= len && memcmp(s + i, "https://", 8) == 0) ||
             (i + 6 <= len && memcmp(s + i, "ftp://", 6) == 0) ||
             (i + 11 <= len && memcmp(s + i, "javascript:", 11) == 0) ||
             (i + 3 <= len && memcmp(s + i, "//", 2) == 0 &&
              (i == 0 || s[i - 1] == '(' || isspace((unsigned char)s[i - 1])) &&
              isalnum((unsigned char)s[i + 2]));
    if (!ok) return 0;
    size_t j = i;
    while (j < len) {
        unsigned char c = (unsigned char)s[j];
        if (isspace(c) || c == ')' || c == ']' || c == '>' || c == '"' || c == '\'') break;
        if (c >= 0x80 && j > i && isdigit((unsigned char)s[j - 1]) && is_camel_split(s, j, len)) break;
        j++;
    }
    return j - i;
}

static void translate_line(FILE *out, const char *line, size_t len, int *in_fence) {
    if (g_keep_md) {
        size_t sp = 0;
        while (sp < len && (line[sp] == ' ' || line[sp] == '\t')) sp++;
        if (sp + 3 <= len && memcmp(line + sp, "```", 3) == 0) {
            *in_fence = !*in_fence; fwrite(line, 1, len, out); return;
        }
        if (*in_fence) { fwrite(line, 1, len, out); return; }
    }
    char *low = xrealloc(NULL, len + 1), *low_e = xrealloc(NULL, len + 1);
    lower_str(line, len, low, 0);
    lower_str(line, len, low_e, 1);

    for (size_t i = 0; i < len; ) {
        if (g_keep_md && line[i] == '`') {
            const char *end = memchr(line + i + 1, '`', len - i - 1);
            if (end) { size_t n = (size_t)(end - (line + i)) + 1; fwrite(line + i, 1, n, out); i += n; continue; }
        }
        if (g_keep_md && i + 2 <= len && line[i] == ']' && line[i + 1] == '(') {
            const char *cp = memchr(line + i + 2, ')', len - i - 2);
            if (cp) { size_t n = (size_t)(cp - (line + i)) + 1; fwrite(line + i, 1, n, out); i += n; continue; }
        }
        if (g_keep_url) {
            size_t ulen = url_span(line, i, len);
            if (ulen) { fwrite(line + i, 1, ulen, out); i += ulen; continue; }
        }
        const char *ph_en = NULL;
        size_t ph_len = match_phrase(line, low, low_e, i, len, &ph_en);
        if (ph_len > 0) {
            emit_cased(out, ph_en, classify_case(line + i, ph_len));
            i += ph_len;
            if (i < len && is_camel_split(line, i, len)) fputc(' ', out);
            continue;
        }
        uint32_t cp = 0;
        size_t clen = utf8_dec(line + i, &cp);
        if (!clen) break;
        if (!cyr_is_letter(cp)) {
            if (isdigit((unsigned char)line[i])) {
                fputc(line[i++], out);
                if (i < len) {
                    uint32_t ncp = 0, after = 0;
                    size_t nlen = utf8_dec(line + i, &ncp);
                    if (ncp == 0x0445 || ncp == 0x0425) {
                        if (i + nlen < len) utf8_dec(line + i + nlen, &after);
                        if (!cyr_is_letter(after)) { fputc('x', out); i += nlen; continue; }
                    }
                    if (is_camel_split(line, i, len)) fputc(' ', out);
                }
                continue;
            }
            fwrite(line + i, 1, clen, out);
            i += clen;
            if (i < len && is_camel_split(line, i, len)) fputc(' ', out);
            continue;
        }
        size_t j = i + clen, split = 0;
        while (j < len) {
            uint32_t ncp = 0;
            size_t nlen = utf8_dec(line + j, &ncp);
            if (!nlen || !cyr_is_letter(ncp)) break;
            if (!split && is_camel_split(line, j, len)) split = j;
            j += nlen;
        }
        const char *wen = lookup_word(line + i, j - i), *sp_en = NULL;
        if (wen) {
            emit_cased(out, wen, classify_case(line + i, j - i));
            i = j;
        } else if (split > i && ((wen = lookup_word(line + i, split - i)) != NULL ||
                   match_phrase(line, low, low_e, split, len, &sp_en) ||
                   lookup_word(line + split, j - split))) {
            if (wen) emit_cased(out, wen, classify_case(line + i, split - i));
            else emit_fallback(out, line + i, split - i);
            fputc(' ', out);
            i = split;
        } else {
            emit_fallback(out, line + i, j - i);
            i = j;
        }
    }
    free(low);
    free(low_e);
}

static void process_stream(FILE *fp) {
    char *line = NULL;
    size_t cap = 0, len = 0;
    int in_fence = 0;
    while (read_line_alloc(fp, &line, &cap, &len)) translate_line(stdout, line, len, &in_fence);
    free(line);
}

int main(int argc, char **argv) {
    int i = 1;
    for (; i < argc && argv[i][0] == '-' && argv[i][1] != '\0'; i++) {
        const char *a = argv[i];
        if (strcmp(a, "--") == 0) { i++; break; }
        if (strcmp(a, "-h") == 0) { fprintf(stderr, "usage: ru2en [-m] [-k] [-t] [-T] [-d path.tsv] [file ...]\n"); return 0; }
        if (strcmp(a, "-m") == 0 || strcmp(a, "-M") == 0) { g_keep_md = (a[1] == 'm'); continue; }
        if (strcmp(a, "-k") == 0 || strcmp(a, "-K") == 0) { g_keep_url = (a[1] == 'k'); continue; }
        if (strcmp(a, "-t") == 0 || strcmp(a, "-T") == 0) { g_translit = (a[1] == 't'); continue; }
        if (strcmp(a, "-d") == 0 && i + 1 < argc) { load_tsv(argv[++i]); continue; }
        fprintf(stderr, "ru2en: invalid option %s\n", a);
        return 1;
    }
    if (i >= argc) process_stream(stdin);
    else for (; i < argc; i++) {
        if (strcmp(argv[i], "-") == 0) { process_stream(stdin); continue; }
        FILE *fp = fopen(argv[i], "rb");
        if (!fp) { fprintf(stderr, "ru2en: cannot open %s\n", argv[i]); return 1; }
        process_stream(fp);
        fclose(fp);
    }
    for (size_t k = 0; k < g_dyn_phrases.len; k++) { free(g_dyn_phrases.items[k].ru); free(g_dyn_phrases.items[k].en); }
    for (size_t k = 0; k < g_dyn_words.len; k++) { free(g_dyn_words.items[k].ru); free(g_dyn_words.items[k].en); }
    free(g_dyn_phrases.items);
    free(g_dyn_words.items);
    return 0;
}
