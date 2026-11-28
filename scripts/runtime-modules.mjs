import assert from "node:assert/strict";
function moduleTokens(source) {
  const tokens = [];
  let index = 0;
  const parentheses = [];
  function scan(interpolation = false) {
    let braces = 0;
    while (index < source.length) {
      if (interpolation && source[index] === "}" && braces === 0) {
        index++;
        return;
      }
      const rest = source.slice(index);
      const ignored = rest.match(/^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/);
      if (ignored) {
        index += ignored[0].length;
        continue;
      }
      const quote = source[index];
      if (quote === "`") {
        tokens.push({ kind: "template", value: "template" });
        index++;
        while (index < source.length && source[index] !== "`") {
          if (source[index] === "\\") index += 2;
          else if (source.slice(index, index + 2) === "${") {
            index += 2;
            tokens.push({ kind: "punctuation", value: "{" });
            scan(true);
            tokens.push({ kind: "punctuation", value: "}" });
          } else index++;
        }
        assert.ok(index < source.length, "Unterminated JavaScript template");
        index++;
        tokens.push({ kind: "template", value: "template" });
        continue;
      }
      if (quote === '"' || quote === "'") {
        let value = "";
        index++;
        while (index < source.length && source[index] !== quote) {
          if (source[index] === "\\") {
            index++;
            // URL specifiers in this application use literal paths. Fail closed
            // rather than silently interpreting escaped module specifiers wrongly.
            value += `\\${source[index++]}`;
          } else {
            value += source[index++];
          }
        }
        assert.ok(index < source.length, "Unterminated JavaScript string");
        index++;
        tokens.push({ kind: "string", value });
        continue;
      }
      const previous = tokens.at(-1)?.value;
      if (quote === "/" && (
        !previous || tokens.at(-1)?.controlClose ||
        /^(?:[=(:,;!&|?{\[]|return|throw|case|=>)$/.test(previous)
      )) {
        // Slash in expression-start position is a regex, not division.
        index++;
        let inClass = false;
        while (index < source.length) {
          const char = source[index++];
          if (char === "\\") index++;
          else if (char === "[") inClass = true;
          else if (char === "]") inClass = false;
          else if (char === "/" && !inClass) break;
        }
        while (/[a-z]/i.test(source[index] || "") && index < source.length) index++;
        tokens.push({ kind: "regex", value: "regex" });
        continue;
      }
      const word = rest.match(/^[\w$]+/);
      const value = word ? word[0] : rest.match(/^(?:=>|\?\.)/)?.[0] || quote;
      let controlClose = false;
      if (value === "(") parentheses.push(/^(?:if|while|for|with|switch|catch)$/.test(previous));
      if (value === ")") controlClose = parentheses.pop() === true;
      if (value === "{") braces++;
      if (value === "}") braces--;
      tokens.push({ kind: word ? "word" : "punctuation", value, controlClose });
      index += value.length;
    }
    assert.ok(!interpolation, "Unterminated JavaScript template interpolation");
  }
  scan();
  return tokens;
}

// Policy inspection may retain external/builtin names; artifact builders stay strict.
export function moduleDependencies(source, { allowExternalSpecifiers = false } = {}) {
  const tokens = moduleTokens(source);
  const dependencies = [];
  const add = (token) => {
    assert.ok(!token.value.includes("\\"), `Escaped module specifier unsupported: ${token.value}`);
    assert.ok(allowExternalSpecifiers || /^(?:\.\.?\/|\/|https?:\/\/)/.test(token.value), `Unsupported bare module specifier: ${token.value}`);
    dependencies.push(token.value);
  };
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.kind !== "word" || !["import", "export"].includes(token.value)) continue;
    if ([".", "?."].includes(tokens[index - 1]?.value)) continue;
    const next = tokens[index + 1];
    if (token.value === "import" && next?.kind === "string") {
      add(next);
    } else if (token.value === "import" && next?.value === "(") {
      assert.ok(
        tokens[index + 2]?.kind === "string" &&
        [")", ","].includes(tokens[index + 3]?.value),
        "Unsupported computed dynamic import: expected a complete literal specifier",
      );
      add(tokens[index + 2]);
    } else if (
      next?.value === "{" || next?.value === "*" ||
      (token.value === "import" && next?.kind === "word")
    ) {
      // Static import/re-export clauses end at their from specifier. Stop at
      // statement boundaries so unrelated later strings cannot become imports.
      for (let cursor = index + 1; cursor < tokens.length; cursor++) {
        if (tokens[cursor].value === ";") break;
        if (
          tokens[cursor].kind === "word" && tokens[cursor].value === "from" &&
          tokens[cursor + 1]?.kind === "string"
        ) {
          add(tokens[cursor + 1]);
          break;
        }
      }
    }
  }
  return dependencies;
}
