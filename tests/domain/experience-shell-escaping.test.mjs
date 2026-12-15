import test from "node:test";
import assert from "node:assert/strict";
import { createAccessibleProductFoundation, renderAccessibleExperienceShell } from "../../src/domain/index.mjs";

// Item 66: the universal workspace shell wrote labels, the persona and the
// user's locale preference into HTML without escaping. A crafted locale or
// label could break out of an attribute and inject markup or script.

test("a locale that is not a language tag is refused", () => {
  for (const locale of ['en" onload="alert(1)', "en><script>", "e n", "../x"]) {
    assert.throws(() => createAccessibleProductFoundation({ locale }), /INVALID_EXPERIENCE_INPUT/);
  }
  for (const locale of ["en", "yo-NG", "zh-Hant-TW", "ha"]) {
    assert.equal(createAccessibleProductFoundation({ locale }).preferences.locale, locale);
  }
});

test("navigation labels, domains and the persona are escaped", () => {
  const html = renderAccessibleExperienceShell({
    workspace: {
      persona: '<img src=x onerror="alert(1)">',
      navigation: [{ nav_id: 'x" onclick="alert(1)', domain_id: '"><script>alert(2)</script>', label: "<b>Grades</b> & reports" }],
      accessibility: createAccessibleProductFoundation({ locale: "en" }),
    },
  });
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /onclick="/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /&lt;b&gt;Grades&lt;\/b&gt; &amp; reports/);
  assert.match(html, /role="navigation"/);
});
