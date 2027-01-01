// Name: Structured Data
// ID: kubohiroyastructureddata
// Description: Named structured data with JSON/YAML codecs for TurboWarp and server compilation.
// By: Hiroya Kubo
// License: MPL-2.0

(function (Scratch) {
  'use strict';

var extension_config_default = {
	id: "kubohiroyastructureddata",
	slug: "structured-data",
	name: "Structured Data",
	description: "Named structured data with JSON/YAML codecs for TurboWarp and server compilation.",
	author: "Hiroya Kubo",
	license: "MPL-2.0",
	docsURI: "https://kubohiroya.github.io/turbowarp-structured-data/",
	blockIconURI: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0OCA0OCI+PHJlY3QgeD0iNCIgeT0iOCIgd2lkdGg9IjQwIiBoZWlnaHQ9IjMyIiByeD0iNiIgZmlsbD0iIzhBNTVENyIvPjxwYXRoIGQ9Ik0xOSAxNWMtMyAwLTIgNy01IDkgMyAyIDIgOSA1IDkiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIzIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cGF0aCBkPSJNMjkgMTVjMyAwIDIgNyA1IDktMyAyLTIgOS01IDkiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIzIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48Y2lyY2xlIGN4PSIyNCIgY3k9IjI0IiByPSIyLjIiIGZpbGw9IiNmZmYiLz48L3N2Zz4=",
	unsandboxed: true
};
function isNamedDataSchemaRefEnabled(source = globalThis) {
	const value = source.__TW_NAMED_DATA_FEATURE_FLAGS__?.NAMED_DATA_SCHEMA_REF;
	return value === void 0 ? false : value === true || value === "true";
}
function isStructuredDataMvpEnabled(source = globalThis) {
	const value = source.STRUCTURED_DATA_MVP;
	return value === void 0 ? true : value === true || value === "true";
}
function isNamedDataRegistryMvpEnabled(source = globalThis) {
	const value = source.NAMED_DATA_REGISTRY_MVP;
	return value === void 0 ? false : value === true || value === "true";
}
function isStructuredSchemaEnabled(source = globalThis) {
	const value = source.STRUCTURED_SCHEMA;
	return value === void 0 ? true : value === true || value === "true";
}
/** Read once by the extension constructor; pure source adapters remain explicit opt-in APIs. */
function isStructuredDocumentSourceEnabled(source = globalThis) {
	const value = source.STRUCTURED_DOCUMENT_SOURCE;
	return value === void 0 ? false : value === true || value === "true";
}
/** Read once by the extension constructor; the document tree copy block needs MVP and this flag. */
function isStructuredDocumentTreeEnabled(source = globalThis) {
	const value = source.STRUCTURED_DOCUMENT_TREE;
	return value === void 0 ? false : value === true || value === "true";
}
var extensionConfig = extension_config_default;
var StructuredDataError = class extends Error {
	constructor(code, message, details = {}) {
		super(`${code}: ${message}`);
		this.name = "StructuredDataError";
		this.code = code;
		this.details = details;
	}
};
function parseJson$1(text) {
	try {
		const value = JSON.parse(String(text));
		assertJsonValue(value);
		return value;
	} catch (error) {
		if (error instanceof StructuredDataError) throw error;
		throw new StructuredDataError("INVALID_JSON", "Input must be valid JSON.");
	}
}
function stringifyJson(value) {
	if (Array.isArray(value)) return `[${value.map(stringifyJson).join(",")}]`;
	if (isJsonObject(value)) return `{${Object.keys(value).sort(compareUnicodeCodePoints).map((key) => `${JSON.stringify(key)}:${stringifyJson(value[key])}`).join(",")}}`;
	return JSON.stringify(value);
}
/**
* Renders a value for the text reporters. A string is returned as is, without JSON quotes or
* escapes; a number or boolean uses its canonical JSON text. Null, arrays, and objects have no
* text form and fail instead of becoming an empty or JSON string.
*/
function scalarToText(value) {
	if (typeof value === "string") return value;
	if (typeof value === "number" || typeof value === "boolean") return stringifyJson(value);
	return typeMismatch(`Text requires a string, number, or boolean; found ${value === null ? "null" : Array.isArray(value) ? "an array" : "an object"}.`);
}
function parsePath(input) {
	const path = String(input);
	if (!path.startsWith("$")) invalidPath();
	const segments = [];
	let cursor = 1;
	while (cursor < path.length) {
		if (path[cursor] === ".") {
			const match = /^[A-Za-z_][A-Za-z0-9_]*/u.exec(path.slice(cursor + 1));
			if (!match) invalidPath();
			segments.push({
				kind: "key",
				value: match[0]
			});
			cursor += match[0].length + 1;
			continue;
		}
		if (path[cursor] !== "[") invalidPath();
		cursor += 1;
		if (path[cursor] === "\"") {
			const end = scanJsonString(path, cursor);
			let key;
			try {
				key = JSON.parse(path.slice(cursor, end));
			} catch {
				invalidPath();
			}
			if (typeof key !== "string" || path[end] !== "]") invalidPath();
			segments.push({
				kind: "key",
				value: key
			});
			cursor = end + 1;
			continue;
		}
		const match = /^(0|[1-9][0-9]*)\]/u.exec(path.slice(cursor));
		if (!match) invalidPath();
		const index = Number(match[1]);
		if (!Number.isSafeInteger(index)) invalidPath();
		segments.push({
			kind: "index",
			value: index
		});
		cursor += match[0].length;
	}
	return segments;
}
function getAtPath(root, segments) {
	let current = root;
	for (const segment of segments) current = readSegment(current, segment);
	return current;
}
function hasAtPath(root, segments) {
	try {
		getAtPath(root, segments);
		return true;
	} catch (error) {
		if (error instanceof StructuredDataError && (error.code === "PATH_NOT_FOUND" || error.code === "INDEX_OUT_OF_RANGE")) return false;
		throw error;
	}
}
function setAtPath(root, segments, replacement) {
	if (segments.length === 0) return cloneJson(replacement);
	return updateParent(root, segments, (parent, segment) => {
		if (segment.kind === "key") {
			if (!isJsonObject(parent)) typeMismatch("Object path segment requires an object.");
			return {
				...parent,
				[segment.value]: cloneJson(replacement)
			};
		}
		if (!Array.isArray(parent)) typeMismatch("Index path segment requires an array.");
		if (segment.value >= parent.length) indexOutOfRange();
		const result = parent.slice();
		result[segment.value] = cloneJson(replacement);
		return result;
	});
}
function deleteAtPath(root, segments) {
	if (segments.length === 0) throw new StructuredDataError("INVALID_PATH", "The root value cannot be deleted.");
	return updateParent(root, segments, (parent, segment) => {
		if (segment.kind === "key") {
			if (!isJsonObject(parent)) typeMismatch("Object path segment requires an object.");
			if (!Object.hasOwn(parent, segment.value)) pathNotFound();
			const result = { ...parent };
			delete result[segment.value];
			return result;
		}
		if (!Array.isArray(parent)) typeMismatch("Index path segment requires an array.");
		if (segment.value >= parent.length) indexOutOfRange();
		const result = parent.slice();
		result.splice(segment.value, 1);
		return result;
	});
}
function keysAtPath(root, segments) {
	const value = getAtPath(root, segments);
	if (!isJsonObject(value)) typeMismatch("Keys require an object.");
	return Object.keys(value).sort(compareUnicodeCodePoints);
}
function lengthAtPath(root, segments) {
	const value = getAtPath(root, segments);
	if (!Array.isArray(value)) typeMismatch("Length requires an array.");
	return value.length;
}
function iterationEntries(root, segments, maximum) {
	if (!Number.isSafeInteger(maximum) || maximum < 1) throw new StructuredDataError("ITERATION_LIMIT_EXCEEDED", "Maximum must be an integer of 1 or more.");
	const value = getAtPath(root, segments);
	const entries = Array.isArray(value) ? value.map((item, index) => ({
		key: String(index),
		value: item
	})) : isJsonObject(value) ? Object.keys(value).sort(compareUnicodeCodePoints).map((key) => ({
		key,
		value: value[key]
	})) : typeMismatch("Iteration requires an array or object.");
	if (entries.length > maximum) throw new StructuredDataError("ITERATION_LIMIT_EXCEEDED", `Collection contains ${entries.length} items, above maximum ${maximum}.`);
	return entries;
}
function updateParent(root, segments, update) {
	const [segment, ...remaining] = segments;
	if (!segment) return root;
	if (remaining.length === 0) return update(root, segment);
	const next = updateParent(readSegment(root, segment), remaining, update);
	if (segment.kind === "key") {
		if (!isJsonObject(root)) typeMismatch("Object path segment requires an object.");
		return {
			...root,
			[segment.value]: next
		};
	}
	if (!Array.isArray(root)) typeMismatch("Index path segment requires an array.");
	const result = root.slice();
	result[segment.value] = next;
	return result;
}
function readSegment(value, segment) {
	if (segment.kind === "key") {
		if (!isJsonObject(value)) typeMismatch("Object path segment requires an object.");
		if (!Object.hasOwn(value, segment.value)) pathNotFound();
		return value[segment.value];
	}
	if (!Array.isArray(value)) typeMismatch("Index path segment requires an array.");
	if (segment.value >= value.length) indexOutOfRange();
	return value[segment.value];
}
function cloneJson(value) {
	if (Array.isArray(value)) return value.map(cloneJson);
	if (isJsonObject(value)) return Object.fromEntries(Object.keys(value).map((key) => [key, cloneJson(value[key])]));
	return value;
}
function assertJsonValue(value) {
	if (value === null || typeof value === "string" || typeof value === "boolean") return;
	if (typeof value === "number" && Number.isFinite(value)) return;
	if (Array.isArray(value)) {
		for (const item of value) assertJsonValue(item);
		return;
	}
	if (typeof value === "object") {
		for (const item of Object.values(value)) assertJsonValue(item);
		return;
	}
	throw new StructuredDataError("INVALID_JSON", "JSON contains an unsupported value.");
}
function isJsonObject(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function scanJsonString(path, start) {
	let escaped = false;
	for (let index = start + 1; index < path.length; index += 1) {
		const character = path[index];
		if (escaped) escaped = false;
		else if (character === "\\") escaped = true;
		else if (character === "\"") return index + 1;
	}
	invalidPath();
}
function compareUnicodeCodePoints(left, right) {
	const leftPoints = Array.from(left, (character) => character.codePointAt(0));
	const rightPoints = Array.from(right, (character) => character.codePointAt(0));
	const length = Math.min(leftPoints.length, rightPoints.length);
	for (let index = 0; index < length; index += 1) {
		const difference = leftPoints[index] - rightPoints[index];
		if (difference !== 0) return difference;
	}
	return leftPoints.length - rightPoints.length;
}
function invalidPath() {
	throw new StructuredDataError("INVALID_PATH", "Path does not match the supported syntax.");
}
function pathNotFound() {
	throw new StructuredDataError("PATH_NOT_FOUND", "Path does not exist.");
}
function typeMismatch(message) {
	throw new StructuredDataError("TYPE_MISMATCH", message);
}
function indexOutOfRange() {
	throw new StructuredDataError("INDEX_OUT_OF_RANGE", "Array index is out of range.");
}
var LOOP_STATE = "structuredDataLoopState";
var operations = {
	parseJson: "write",
	parseYaml: "write",
	parseJsonWithSchema: "write",
	parseYamlWithSchema: "write",
	copyDocumentTree: "write",
	setJsonAtPath: "write",
	copyAtPath: "write",
	appendJson: "insert",
	insertJson: "insert",
	swapItems: "swap",
	deleteStructuredData: "delete",
	deleteAtPath: "delete",
	toJson: "read",
	toYaml: "read",
	hasStructuredData: "read",
	hasPath: "read",
	getJsonAtPath: "read",
	getTextAtPath: "read",
	typeAtPath: "read",
	keysAtPath: "read",
	lengthAtPath: "read",
	forEachAtPath: "read",
	schemaOf: "read"
};
/**
* The block being run. In the interpreter peekStack() names the enclosing command, while frame.op
* changes for each nested reporter. Compiled blocks use the stack.
*/
function runningBlockId(running) {
	const thread = running;
	return (thread.isCompiled ? void 0 : thread.peekStackFrame?.()?.op?.id) || thread.peekStack?.();
}
var Observations = class {
	constructor(registry) {
		this.registry = registry;
		this.watches = /* @__PURE__ */ new WeakMap();
		this.threads = /* @__PURE__ */ new WeakMap();
		this.nextThread = 0;
		this.sending = false;
	}
	/** Install once before the VM caches primitive methods. Never instrument internal lookups. */
	install(owner) {
		for (const opcode of Object.keys(operations)) {
			const run = owner[opcode].bind(owner);
			owner[opcode] = (args, util) => {
				const watches = this.watches.get(util.target);
				if (!watches?.size || this.sending) return run(args, util);
				if (opcode === "forEachAtPath" && util.stackFrame["structuredDataLoopState"]) return run(args, util);
				const input = args;
				const name = String(input.NAME).trim();
				const before = this.registry(util.target)?.get(name);
				const source = opcode === "copyAtPath" ? this.registry(util.target)?.get(String(input.FROM).trim()) : void 0;
				let failure;
				try {
					return run(args, util);
				} catch (error) {
					failure = error;
					throw error;
				} finally {
					this.publish(watches, name, util, opcode, input, before, source, failure);
				}
			};
		}
	}
	connect(target, scope, sink) {
		const watches = this.watches.get(target) ?? /* @__PURE__ */ new Set();
		const watch = {
			scope: { ...scope },
			sink
		};
		watches.add(watch);
		this.watches.set(target, watches);
		this.sending = true;
		try {
			this.registry(target)?.forEach((binding, name) => {
				this.send(watch, {
					name,
					op: "snapshot",
					threadId: "initial",
					path: "$"
				}, () => ({
					afterRevision: String(binding.revision),
					diff: { value: cloneJson(binding.value) }
				}));
			});
		} finally {
			this.sending = false;
		}
		return () => {
			watches.delete(watch);
		};
	}
	clear() {
		this.watches = /* @__PURE__ */ new WeakMap();
	}
	send(watch, header, detail) {
		try {
			const event = {
				...watch.scope,
				...header
			};
			if (watch.sink.hasSubscribers(event)) watch.sink.emit(event, detail);
		} catch {}
	}
	publish(watches, name, util, opcode, args, before, source, failure) {
		this.sending = true;
		try {
			const after = this.registry(util.target)?.get(name);
			const threadId = this.threads.get(util.thread) ?? String(++this.nextThread);
			this.threads.set(util.thread, threadId);
			const blockId = runningBlockId(util.thread);
			const op = operations[opcode];
			const header = {
				op,
				name,
				threadId,
				path: String(args.PATH ?? "$"),
				...blockId ? { blockId } : {}
			};
			for (const watch of watches) this.send(watch, header, () => ({
				...before && { beforeRevision: String(before.revision) },
				...after && { afterRevision: String(after.revision) },
				...failure !== void 0 && { error: { code: failure instanceof StructuredDataError ? failure.code : "UNKNOWN" } },
				diff: {
					opcode,
					...op === "swap" && { indices: [Number(args.A), Number(args.B)] },
					...opcode === "insertJson" && { index: Number(args.INDEX) },
					...opcode === "copyAtPath" && { from: {
						name: String(args.FROM).trim(),
						path: String(args.SOURCE),
						...source && { revision: String(source.revision) }
					} },
					...before !== after && (after ? { value: cloneJson(after.value) } : { deleted: true })
				}
			}));
		} catch {} finally {
			this.sending = false;
		}
	}
};
/**
* Creates a JSON scanner on the given text.
* If ignoreTrivia is set, whitespaces or comments are ignored.
*/
function createScanner(text, ignoreTrivia = false) {
	const len = text.length;
	let pos = 0, value = "", tokenOffset = 0, token = 16, lineNumber = 0, lineStartOffset = 0, tokenLineStartOffset = 0, prevTokenLineStartOffset = 0, scanError = 0;
	function scanHexDigits(count, exact) {
		let digits = 0;
		let value = 0;
		while (digits < count || !exact) {
			let ch = text.charCodeAt(pos);
			if (ch >= 48 && ch <= 57) value = value * 16 + ch - 48;
			else if (ch >= 65 && ch <= 70) value = value * 16 + ch - 65 + 10;
			else if (ch >= 97 && ch <= 102) value = value * 16 + ch - 97 + 10;
			else break;
			pos++;
			digits++;
		}
		if (digits < count) value = -1;
		return value;
	}
	function setPosition(newPosition) {
		pos = newPosition;
		value = "";
		tokenOffset = 0;
		token = 16;
		scanError = 0;
	}
	function scanNumber() {
		let start = pos;
		if (text.charCodeAt(pos) === 48) pos++;
		else {
			pos++;
			while (pos < text.length && isDigit(text.charCodeAt(pos))) pos++;
		}
		if (pos < text.length && text.charCodeAt(pos) === 46) {
			pos++;
			if (pos < text.length && isDigit(text.charCodeAt(pos))) {
				pos++;
				while (pos < text.length && isDigit(text.charCodeAt(pos))) pos++;
			} else {
				scanError = 3;
				return text.substring(start, pos);
			}
		}
		let end = pos;
		if (pos < text.length && (text.charCodeAt(pos) === 69 || text.charCodeAt(pos) === 101)) {
			pos++;
			if (pos < text.length && text.charCodeAt(pos) === 43 || text.charCodeAt(pos) === 45) pos++;
			if (pos < text.length && isDigit(text.charCodeAt(pos))) {
				pos++;
				while (pos < text.length && isDigit(text.charCodeAt(pos))) pos++;
				end = pos;
			} else scanError = 3;
		}
		return text.substring(start, end);
	}
	function scanString() {
		let result = "", start = pos;
		while (true) {
			if (pos >= len) {
				result += text.substring(start, pos);
				scanError = 2;
				break;
			}
			const ch = text.charCodeAt(pos);
			if (ch === 34) {
				result += text.substring(start, pos);
				pos++;
				break;
			}
			if (ch === 92) {
				result += text.substring(start, pos);
				pos++;
				if (pos >= len) {
					scanError = 2;
					break;
				}
				switch (text.charCodeAt(pos++)) {
					case 34:
						result += "\"";
						break;
					case 92:
						result += "\\";
						break;
					case 47:
						result += "/";
						break;
					case 98:
						result += "\b";
						break;
					case 102:
						result += "\f";
						break;
					case 110:
						result += "\n";
						break;
					case 114:
						result += "\r";
						break;
					case 116:
						result += "	";
						break;
					case 117:
						const ch3 = scanHexDigits(4, true);
						if (ch3 >= 0) result += String.fromCharCode(ch3);
						else scanError = 4;
						break;
					default: scanError = 5;
				}
				start = pos;
				continue;
			}
			if (ch >= 0 && ch <= 31) {
				if (isLineBreak(ch)) {
					result += text.substring(start, pos);
					scanError = 2;
					break;
				} else scanError = 6;
			}
			pos++;
		}
		return result;
	}
	function scanNext() {
		value = "";
		scanError = 0;
		tokenOffset = pos;
		lineStartOffset = lineNumber;
		prevTokenLineStartOffset = tokenLineStartOffset;
		if (pos >= len) {
			tokenOffset = len;
			return token = 17;
		}
		let code = text.charCodeAt(pos);
		if (isWhiteSpace(code)) {
			do {
				pos++;
				value += String.fromCharCode(code);
				code = text.charCodeAt(pos);
			} while (isWhiteSpace(code));
			return token = 15;
		}
		if (isLineBreak(code)) {
			pos++;
			value += String.fromCharCode(code);
			if (code === 13 && text.charCodeAt(pos) === 10) {
				pos++;
				value += "\n";
			}
			lineNumber++;
			tokenLineStartOffset = pos;
			return token = 14;
		}
		switch (code) {
			case 123:
				pos++;
				return token = 1;
			case 125:
				pos++;
				return token = 2;
			case 91:
				pos++;
				return token = 3;
			case 93:
				pos++;
				return token = 4;
			case 58:
				pos++;
				return token = 6;
			case 44:
				pos++;
				return token = 5;
			case 34:
				pos++;
				value = scanString();
				return token = 10;
			case 47:
				const start = pos - 1;
				if (text.charCodeAt(pos + 1) === 47) {
					pos += 2;
					while (pos < len) {
						if (isLineBreak(text.charCodeAt(pos))) break;
						pos++;
					}
					value = text.substring(start, pos);
					return token = 12;
				}
				if (text.charCodeAt(pos + 1) === 42) {
					pos += 2;
					const safeLength = len - 1;
					let commentClosed = false;
					while (pos < safeLength) {
						const ch = text.charCodeAt(pos);
						if (ch === 42 && text.charCodeAt(pos + 1) === 47) {
							pos += 2;
							commentClosed = true;
							break;
						}
						pos++;
						if (isLineBreak(ch)) {
							if (ch === 13 && text.charCodeAt(pos) === 10) pos++;
							lineNumber++;
							tokenLineStartOffset = pos;
						}
					}
					if (!commentClosed) {
						pos++;
						scanError = 1;
					}
					value = text.substring(start, pos);
					return token = 13;
				}
				value += String.fromCharCode(code);
				pos++;
				return token = 16;
			case 45:
				value += String.fromCharCode(code);
				pos++;
				if (pos === len || !isDigit(text.charCodeAt(pos))) return token = 16;
			case 48:
			case 49:
			case 50:
			case 51:
			case 52:
			case 53:
			case 54:
			case 55:
			case 56:
			case 57:
				value += scanNumber();
				return token = 11;
			default:
				while (pos < len && isUnknownContentCharacter(code)) {
					pos++;
					code = text.charCodeAt(pos);
				}
				if (tokenOffset !== pos) {
					value = text.substring(tokenOffset, pos);
					switch (value) {
						case "true": return token = 8;
						case "false": return token = 9;
						case "null": return token = 7;
					}
					return token = 16;
				}
				value += String.fromCharCode(code);
				pos++;
				return token = 16;
		}
	}
	function isUnknownContentCharacter(code) {
		if (isWhiteSpace(code) || isLineBreak(code)) return false;
		switch (code) {
			case 125:
			case 93:
			case 123:
			case 91:
			case 34:
			case 58:
			case 44:
			case 47: return false;
		}
		return true;
	}
	function scanNextNonTrivia() {
		let result;
		do
			result = scanNext();
		while (result >= 12 && result <= 15);
		return result;
	}
	return {
		setPosition,
		getPosition: () => pos,
		scan: ignoreTrivia ? scanNextNonTrivia : scanNext,
		getToken: () => token,
		getTokenValue: () => value,
		getTokenOffset: () => tokenOffset,
		getTokenLength: () => pos - tokenOffset,
		getTokenStartLine: () => lineStartOffset,
		getTokenStartCharacter: () => tokenOffset - prevTokenLineStartOffset,
		getTokenError: () => scanError
	};
}
function isWhiteSpace(ch) {
	return ch === 32 || ch === 9;
}
function isLineBreak(ch) {
	return ch === 10 || ch === 13;
}
function isDigit(ch) {
	return ch >= 48 && ch <= 57;
}
var CharacterCodes;
(function(CharacterCodes) {
	CharacterCodes[CharacterCodes["lineFeed"] = 10] = "lineFeed";
	CharacterCodes[CharacterCodes["carriageReturn"] = 13] = "carriageReturn";
	CharacterCodes[CharacterCodes["space"] = 32] = "space";
	CharacterCodes[CharacterCodes["_0"] = 48] = "_0";
	CharacterCodes[CharacterCodes["_1"] = 49] = "_1";
	CharacterCodes[CharacterCodes["_2"] = 50] = "_2";
	CharacterCodes[CharacterCodes["_3"] = 51] = "_3";
	CharacterCodes[CharacterCodes["_4"] = 52] = "_4";
	CharacterCodes[CharacterCodes["_5"] = 53] = "_5";
	CharacterCodes[CharacterCodes["_6"] = 54] = "_6";
	CharacterCodes[CharacterCodes["_7"] = 55] = "_7";
	CharacterCodes[CharacterCodes["_8"] = 56] = "_8";
	CharacterCodes[CharacterCodes["_9"] = 57] = "_9";
	CharacterCodes[CharacterCodes["a"] = 97] = "a";
	CharacterCodes[CharacterCodes["b"] = 98] = "b";
	CharacterCodes[CharacterCodes["c"] = 99] = "c";
	CharacterCodes[CharacterCodes["d"] = 100] = "d";
	CharacterCodes[CharacterCodes["e"] = 101] = "e";
	CharacterCodes[CharacterCodes["f"] = 102] = "f";
	CharacterCodes[CharacterCodes["g"] = 103] = "g";
	CharacterCodes[CharacterCodes["h"] = 104] = "h";
	CharacterCodes[CharacterCodes["i"] = 105] = "i";
	CharacterCodes[CharacterCodes["j"] = 106] = "j";
	CharacterCodes[CharacterCodes["k"] = 107] = "k";
	CharacterCodes[CharacterCodes["l"] = 108] = "l";
	CharacterCodes[CharacterCodes["m"] = 109] = "m";
	CharacterCodes[CharacterCodes["n"] = 110] = "n";
	CharacterCodes[CharacterCodes["o"] = 111] = "o";
	CharacterCodes[CharacterCodes["p"] = 112] = "p";
	CharacterCodes[CharacterCodes["q"] = 113] = "q";
	CharacterCodes[CharacterCodes["r"] = 114] = "r";
	CharacterCodes[CharacterCodes["s"] = 115] = "s";
	CharacterCodes[CharacterCodes["t"] = 116] = "t";
	CharacterCodes[CharacterCodes["u"] = 117] = "u";
	CharacterCodes[CharacterCodes["v"] = 118] = "v";
	CharacterCodes[CharacterCodes["w"] = 119] = "w";
	CharacterCodes[CharacterCodes["x"] = 120] = "x";
	CharacterCodes[CharacterCodes["y"] = 121] = "y";
	CharacterCodes[CharacterCodes["z"] = 122] = "z";
	CharacterCodes[CharacterCodes["A"] = 65] = "A";
	CharacterCodes[CharacterCodes["B"] = 66] = "B";
	CharacterCodes[CharacterCodes["C"] = 67] = "C";
	CharacterCodes[CharacterCodes["D"] = 68] = "D";
	CharacterCodes[CharacterCodes["E"] = 69] = "E";
	CharacterCodes[CharacterCodes["F"] = 70] = "F";
	CharacterCodes[CharacterCodes["G"] = 71] = "G";
	CharacterCodes[CharacterCodes["H"] = 72] = "H";
	CharacterCodes[CharacterCodes["I"] = 73] = "I";
	CharacterCodes[CharacterCodes["J"] = 74] = "J";
	CharacterCodes[CharacterCodes["K"] = 75] = "K";
	CharacterCodes[CharacterCodes["L"] = 76] = "L";
	CharacterCodes[CharacterCodes["M"] = 77] = "M";
	CharacterCodes[CharacterCodes["N"] = 78] = "N";
	CharacterCodes[CharacterCodes["O"] = 79] = "O";
	CharacterCodes[CharacterCodes["P"] = 80] = "P";
	CharacterCodes[CharacterCodes["Q"] = 81] = "Q";
	CharacterCodes[CharacterCodes["R"] = 82] = "R";
	CharacterCodes[CharacterCodes["S"] = 83] = "S";
	CharacterCodes[CharacterCodes["T"] = 84] = "T";
	CharacterCodes[CharacterCodes["U"] = 85] = "U";
	CharacterCodes[CharacterCodes["V"] = 86] = "V";
	CharacterCodes[CharacterCodes["W"] = 87] = "W";
	CharacterCodes[CharacterCodes["X"] = 88] = "X";
	CharacterCodes[CharacterCodes["Y"] = 89] = "Y";
	CharacterCodes[CharacterCodes["Z"] = 90] = "Z";
	CharacterCodes[CharacterCodes["asterisk"] = 42] = "asterisk";
	CharacterCodes[CharacterCodes["backslash"] = 92] = "backslash";
	CharacterCodes[CharacterCodes["closeBrace"] = 125] = "closeBrace";
	CharacterCodes[CharacterCodes["closeBracket"] = 93] = "closeBracket";
	CharacterCodes[CharacterCodes["colon"] = 58] = "colon";
	CharacterCodes[CharacterCodes["comma"] = 44] = "comma";
	CharacterCodes[CharacterCodes["dot"] = 46] = "dot";
	CharacterCodes[CharacterCodes["doubleQuote"] = 34] = "doubleQuote";
	CharacterCodes[CharacterCodes["minus"] = 45] = "minus";
	CharacterCodes[CharacterCodes["openBrace"] = 123] = "openBrace";
	CharacterCodes[CharacterCodes["openBracket"] = 91] = "openBracket";
	CharacterCodes[CharacterCodes["plus"] = 43] = "plus";
	CharacterCodes[CharacterCodes["slash"] = 47] = "slash";
	CharacterCodes[CharacterCodes["formFeed"] = 12] = "formFeed";
	CharacterCodes[CharacterCodes["tab"] = 9] = "tab";
})(CharacterCodes || (CharacterCodes = {}));
new Array(20).fill(0).map((_, index) => {
	return " ".repeat(index);
});
var maxCachedValues = 200;
new Array(maxCachedValues).fill(0).map((_, index) => {
	return "\n" + " ".repeat(index);
}), new Array(maxCachedValues).fill(0).map((_, index) => {
	return "\r" + " ".repeat(index);
}), new Array(maxCachedValues).fill(0).map((_, index) => {
	return "\r\n" + " ".repeat(index);
}), new Array(maxCachedValues).fill(0).map((_, index) => {
	return "\n" + "	".repeat(index);
}), new Array(maxCachedValues).fill(0).map((_, index) => {
	return "\r" + "	".repeat(index);
}), new Array(maxCachedValues).fill(0).map((_, index) => {
	return "\r\n" + "	".repeat(index);
});
var ParseOptions;
(function(ParseOptions) {
	ParseOptions.DEFAULT = { allowTrailingComma: false };
})(ParseOptions || (ParseOptions = {}));
/**
* Parses the given text and returns the object the JSON content represents. On invalid input, the parser tries to be as fault tolerant as possible, but still return a result.
* Therefore always check the errors list to find out if the input was valid.
*/
function parse$2(text, errors = [], options = ParseOptions.DEFAULT) {
	let currentProperty = null;
	let currentParent = [];
	const previousParents = [];
	function onValue(value) {
		if (Array.isArray(currentParent)) currentParent.push(value);
		else if (currentProperty !== null) currentParent[currentProperty] = value;
	}
	visit$2(text, {
		onObjectBegin: () => {
			const object = {};
			onValue(object);
			previousParents.push(currentParent);
			currentParent = object;
			currentProperty = null;
		},
		onObjectProperty: (name) => {
			currentProperty = name;
		},
		onObjectEnd: () => {
			currentParent = previousParents.pop();
		},
		onArrayBegin: () => {
			const array = [];
			onValue(array);
			previousParents.push(currentParent);
			currentParent = array;
			currentProperty = null;
		},
		onArrayEnd: () => {
			currentParent = previousParents.pop();
		},
		onLiteralValue: onValue,
		onError: (error, offset, length) => {
			errors.push({
				error,
				offset,
				length
			});
		}
	}, options);
	return currentParent[0];
}
/**
* Parses the given text and invokes the visitor functions for each object, array and literal reached.
*/
function visit$2(text, visitor, options = ParseOptions.DEFAULT) {
	const _scanner = createScanner(text, false);
	const _jsonPath = [];
	let suppressedCallbacks = 0;
	function toNoArgVisit(visitFunction) {
		return visitFunction ? () => suppressedCallbacks === 0 && visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
	}
	function toOneArgVisit(visitFunction) {
		return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
	}
	function toOneArgVisitWithPath(visitFunction) {
		return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice()) : () => true;
	}
	function toBeginVisit(visitFunction) {
		return visitFunction ? () => {
			if (suppressedCallbacks > 0) suppressedCallbacks++;
			else if (visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice()) === false) suppressedCallbacks = 1;
		} : () => true;
	}
	function toEndVisit(visitFunction) {
		return visitFunction ? () => {
			if (suppressedCallbacks > 0) suppressedCallbacks--;
			if (suppressedCallbacks === 0) visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter());
		} : () => true;
	}
	const onObjectBegin = toBeginVisit(visitor.onObjectBegin), onObjectProperty = toOneArgVisitWithPath(visitor.onObjectProperty), onObjectEnd = toEndVisit(visitor.onObjectEnd), onArrayBegin = toBeginVisit(visitor.onArrayBegin), onArrayEnd = toEndVisit(visitor.onArrayEnd), onLiteralValue = toOneArgVisitWithPath(visitor.onLiteralValue), onSeparator = toOneArgVisit(visitor.onSeparator), onComment = toNoArgVisit(visitor.onComment), onError = toOneArgVisit(visitor.onError);
	const disallowComments = options && options.disallowComments;
	const allowTrailingComma = options && options.allowTrailingComma;
	function scanNext() {
		while (true) {
			const token = _scanner.scan();
			switch (_scanner.getTokenError()) {
				case 4:
					handleError(14);
					break;
				case 5:
					handleError(15);
					break;
				case 3:
					handleError(13);
					break;
				case 1:
					if (!disallowComments) handleError(11);
					break;
				case 2:
					handleError(12);
					break;
				case 6: handleError(16);
			}
			switch (token) {
				case 12:
				case 13:
					if (disallowComments) handleError(10);
					else onComment();
					break;
				case 16:
					handleError(1);
					break;
				case 15:
				case 14: break;
				default: return token;
			}
		}
	}
	function handleError(error, skipUntilAfter = [], skipUntil = []) {
		onError(error);
		if (skipUntilAfter.length + skipUntil.length > 0) {
			let token = _scanner.getToken();
			while (token !== 17) {
				if (skipUntilAfter.indexOf(token) !== -1) {
					scanNext();
					break;
				} else if (skipUntil.indexOf(token) !== -1) break;
				token = scanNext();
			}
		}
	}
	function parseString(isValue) {
		const value = _scanner.getTokenValue();
		if (isValue) onLiteralValue(value);
		else {
			onObjectProperty(value);
			_jsonPath.push(value);
		}
		scanNext();
		return true;
	}
	function parseLiteral() {
		switch (_scanner.getToken()) {
			case 11:
				const tokenValue = _scanner.getTokenValue();
				let value = Number(tokenValue);
				if (isNaN(value)) {
					handleError(2);
					value = 0;
				}
				onLiteralValue(value);
				break;
			case 7:
				onLiteralValue(null);
				break;
			case 8:
				onLiteralValue(true);
				break;
			case 9:
				onLiteralValue(false);
				break;
			default: return false;
		}
		scanNext();
		return true;
	}
	function parseProperty() {
		if (_scanner.getToken() !== 10) {
			handleError(3, [], [2, 5]);
			return false;
		}
		parseString(false);
		if (_scanner.getToken() === 6) {
			onSeparator(":");
			scanNext();
			if (!parseValue()) handleError(4, [], [2, 5]);
		} else handleError(5, [], [2, 5]);
		_jsonPath.pop();
		return true;
	}
	function parseObject() {
		onObjectBegin();
		scanNext();
		let needsComma = false;
		while (_scanner.getToken() !== 2 && _scanner.getToken() !== 17) {
			if (_scanner.getToken() === 5) {
				if (!needsComma) handleError(4, [], []);
				onSeparator(",");
				scanNext();
				if (_scanner.getToken() === 2 && allowTrailingComma) break;
			} else if (needsComma) handleError(6, [], []);
			if (!parseProperty()) handleError(4, [], [2, 5]);
			needsComma = true;
		}
		onObjectEnd();
		if (_scanner.getToken() !== 2) handleError(7, [2], []);
		else scanNext();
		return true;
	}
	function parseArray() {
		onArrayBegin();
		scanNext();
		let isFirstElement = true;
		let needsComma = false;
		while (_scanner.getToken() !== 4 && _scanner.getToken() !== 17) {
			if (_scanner.getToken() === 5) {
				if (!needsComma) handleError(4, [], []);
				onSeparator(",");
				scanNext();
				if (_scanner.getToken() === 4 && allowTrailingComma) break;
			} else if (needsComma) handleError(6, [], []);
			if (isFirstElement) {
				_jsonPath.push(0);
				isFirstElement = false;
			} else _jsonPath[_jsonPath.length - 1]++;
			if (!parseValue()) handleError(4, [], [4, 5]);
			needsComma = true;
		}
		onArrayEnd();
		if (!isFirstElement) _jsonPath.pop();
		if (_scanner.getToken() !== 4) handleError(8, [4], []);
		else scanNext();
		return true;
	}
	function parseValue() {
		switch (_scanner.getToken()) {
			case 3: return parseArray();
			case 1: return parseObject();
			case 10: return parseString(true);
			default: return parseLiteral();
		}
	}
	scanNext();
	if (_scanner.getToken() === 17) {
		if (options.allowEmptyContent) return true;
		handleError(4, [], []);
		return false;
	}
	if (!parseValue()) {
		handleError(4, [], []);
		return false;
	}
	if (_scanner.getToken() !== 17) handleError(9, [], []);
	return true;
}
var ScanError;
(function(ScanError) {
	ScanError[ScanError["None"] = 0] = "None";
	ScanError[ScanError["UnexpectedEndOfComment"] = 1] = "UnexpectedEndOfComment";
	ScanError[ScanError["UnexpectedEndOfString"] = 2] = "UnexpectedEndOfString";
	ScanError[ScanError["UnexpectedEndOfNumber"] = 3] = "UnexpectedEndOfNumber";
	ScanError[ScanError["InvalidUnicode"] = 4] = "InvalidUnicode";
	ScanError[ScanError["InvalidEscapeCharacter"] = 5] = "InvalidEscapeCharacter";
	ScanError[ScanError["InvalidCharacter"] = 6] = "InvalidCharacter";
})(ScanError || (ScanError = {}));
var SyntaxKind;
(function(SyntaxKind) {
	SyntaxKind[SyntaxKind["OpenBraceToken"] = 1] = "OpenBraceToken";
	SyntaxKind[SyntaxKind["CloseBraceToken"] = 2] = "CloseBraceToken";
	SyntaxKind[SyntaxKind["OpenBracketToken"] = 3] = "OpenBracketToken";
	SyntaxKind[SyntaxKind["CloseBracketToken"] = 4] = "CloseBracketToken";
	SyntaxKind[SyntaxKind["CommaToken"] = 5] = "CommaToken";
	SyntaxKind[SyntaxKind["ColonToken"] = 6] = "ColonToken";
	SyntaxKind[SyntaxKind["NullKeyword"] = 7] = "NullKeyword";
	SyntaxKind[SyntaxKind["TrueKeyword"] = 8] = "TrueKeyword";
	SyntaxKind[SyntaxKind["FalseKeyword"] = 9] = "FalseKeyword";
	SyntaxKind[SyntaxKind["StringLiteral"] = 10] = "StringLiteral";
	SyntaxKind[SyntaxKind["NumericLiteral"] = 11] = "NumericLiteral";
	SyntaxKind[SyntaxKind["LineCommentTrivia"] = 12] = "LineCommentTrivia";
	SyntaxKind[SyntaxKind["BlockCommentTrivia"] = 13] = "BlockCommentTrivia";
	SyntaxKind[SyntaxKind["LineBreakTrivia"] = 14] = "LineBreakTrivia";
	SyntaxKind[SyntaxKind["Trivia"] = 15] = "Trivia";
	SyntaxKind[SyntaxKind["Unknown"] = 16] = "Unknown";
	SyntaxKind[SyntaxKind["EOF"] = 17] = "EOF";
})(SyntaxKind || (SyntaxKind = {}));
/**
* Parses the given text and returns the object the JSON content represents. On invalid input, the parser tries to be as fault tolerant as possible, but still return a result.
* Therefore, always check the errors list to find out if the input was valid.
*/
var parse$1 = parse$2;
var ParseErrorCode;
(function(ParseErrorCode) {
	ParseErrorCode[ParseErrorCode["InvalidSymbol"] = 1] = "InvalidSymbol";
	ParseErrorCode[ParseErrorCode["InvalidNumberFormat"] = 2] = "InvalidNumberFormat";
	ParseErrorCode[ParseErrorCode["PropertyNameExpected"] = 3] = "PropertyNameExpected";
	ParseErrorCode[ParseErrorCode["ValueExpected"] = 4] = "ValueExpected";
	ParseErrorCode[ParseErrorCode["ColonExpected"] = 5] = "ColonExpected";
	ParseErrorCode[ParseErrorCode["CommaExpected"] = 6] = "CommaExpected";
	ParseErrorCode[ParseErrorCode["CloseBraceExpected"] = 7] = "CloseBraceExpected";
	ParseErrorCode[ParseErrorCode["CloseBracketExpected"] = 8] = "CloseBracketExpected";
	ParseErrorCode[ParseErrorCode["EndOfFileExpected"] = 9] = "EndOfFileExpected";
	ParseErrorCode[ParseErrorCode["InvalidCommentToken"] = 10] = "InvalidCommentToken";
	ParseErrorCode[ParseErrorCode["UnexpectedEndOfComment"] = 11] = "UnexpectedEndOfComment";
	ParseErrorCode[ParseErrorCode["UnexpectedEndOfString"] = 12] = "UnexpectedEndOfString";
	ParseErrorCode[ParseErrorCode["UnexpectedEndOfNumber"] = 13] = "UnexpectedEndOfNumber";
	ParseErrorCode[ParseErrorCode["InvalidUnicode"] = 14] = "InvalidUnicode";
	ParseErrorCode[ParseErrorCode["InvalidEscapeCharacter"] = 15] = "InvalidEscapeCharacter";
	ParseErrorCode[ParseErrorCode["InvalidCharacter"] = 16] = "InvalidCharacter";
})(ParseErrorCode || (ParseErrorCode = {}));
function printParseErrorCode(code) {
	switch (code) {
		case 1: return "InvalidSymbol";
		case 2: return "InvalidNumberFormat";
		case 3: return "PropertyNameExpected";
		case 4: return "ValueExpected";
		case 5: return "ColonExpected";
		case 6: return "CommaExpected";
		case 7: return "CloseBraceExpected";
		case 8: return "CloseBracketExpected";
		case 9: return "EndOfFileExpected";
		case 10: return "InvalidCommentToken";
		case 11: return "UnexpectedEndOfComment";
		case 12: return "UnexpectedEndOfString";
		case 13: return "UnexpectedEndOfNumber";
		case 14: return "InvalidUnicode";
		case 15: return "InvalidEscapeCharacter";
		case 16: return "InvalidCharacter";
	}
	return "<unknown ParseErrorCode>";
}
var ALIAS = Symbol.for("yaml.alias");
var DOC = Symbol.for("yaml.document");
var MAP = Symbol.for("yaml.map");
var PAIR = Symbol.for("yaml.pair");
var SCALAR$1 = Symbol.for("yaml.scalar");
var SEQ = Symbol.for("yaml.seq");
var NODE_TYPE = Symbol.for("yaml.node.type");
var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR$1;
var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
function isCollection(node) {
	if (node && typeof node === "object") switch (node[NODE_TYPE]) {
		case MAP:
		case SEQ: return true;
	}
	return false;
}
function isNode(node) {
	if (node && typeof node === "object") switch (node[NODE_TYPE]) {
		case ALIAS:
		case MAP:
		case SCALAR$1:
		case SEQ: return true;
	}
	return false;
}
var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
var BREAK$1 = Symbol("break visit");
var SKIP$1 = Symbol("skip children");
var REMOVE$1 = Symbol("remove node");
/**
* Apply a visitor to an AST node or document.
*
* Walks through the tree (depth-first) starting from `node`, calling a
* `visitor` function with three arguments:
*   - `key`: For sequence values and map `Pair`, the node's index in the
*     collection. Within a `Pair`, `'key'` or `'value'`, correspondingly.
*     `null` for the root node.
*   - `node`: The current node.
*   - `path`: The ancestry of the current node.
*
* The return value of the visitor may be used to control the traversal:
*   - `undefined` (default): Do nothing and continue
*   - `visit.SKIP`: Do not visit the children of this node, continue with next
*     sibling
*   - `visit.BREAK`: Terminate traversal completely
*   - `visit.REMOVE`: Remove the current node, then continue with the next one
*   - `Node`: Replace the current node, then continue by visiting it
*   - `number`: While iterating the items of a sequence or map, set the index
*     of the next step. This is useful especially if the index of the current
*     node has changed.
*
* If `visitor` is a single function, it will be called with all values
* encountered in the tree, including e.g. `null` values. Alternatively,
* separate visitor functions may be defined for each `Map`, `Pair`, `Seq`,
* `Alias` and `Scalar` node. To define the same visitor function for more than
* one node type, use the `Collection` (map and seq), `Value` (map, seq & scalar)
* and `Node` (alias, map, seq & scalar) targets. Of all these, only the most
* specific defined one will be used for each node.
*/
function visit$1(node, visitor) {
	const visitor_ = initVisitor(visitor);
	if (isDocument(node)) {
		if (visit_(null, node.contents, visitor_, Object.freeze([node])) === REMOVE$1) node.contents = null;
	} else visit_(null, node, visitor_, Object.freeze([]));
}
/** Terminate visit traversal completely */
visit$1.BREAK = BREAK$1;
/** Do not visit the children of the current node */
visit$1.SKIP = SKIP$1;
/** Remove the current node */
visit$1.REMOVE = REMOVE$1;
function visit_(key, node, visitor, path) {
	const ctrl = callVisitor(key, node, visitor, path);
	if (isNode(ctrl) || isPair(ctrl)) {
		replaceNode(key, path, ctrl);
		return visit_(key, ctrl, visitor, path);
	}
	if (typeof ctrl !== "symbol") {
		if (isCollection(node)) {
			path = Object.freeze(path.concat(node));
			for (let i = 0; i < node.items.length; ++i) {
				const ci = visit_(i, node.items[i], visitor, path);
				if (typeof ci === "number") i = ci - 1;
				else if (ci === BREAK$1) return BREAK$1;
				else if (ci === REMOVE$1) {
					node.items.splice(i, 1);
					i -= 1;
				}
			}
		} else if (isPair(node)) {
			path = Object.freeze(path.concat(node));
			const ck = visit_("key", node.key, visitor, path);
			if (ck === BREAK$1) return BREAK$1;
			else if (ck === REMOVE$1) node.key = null;
			const cv = visit_("value", node.value, visitor, path);
			if (cv === BREAK$1) return BREAK$1;
			else if (cv === REMOVE$1) node.value = null;
		}
	}
	return ctrl;
}
/**
* Apply an async visitor to an AST node or document.
*
* Walks through the tree (depth-first) starting from `node`, calling a
* `visitor` function with three arguments:
*   - `key`: For sequence values and map `Pair`, the node's index in the
*     collection. Within a `Pair`, `'key'` or `'value'`, correspondingly.
*     `null` for the root node.
*   - `node`: The current node.
*   - `path`: The ancestry of the current node.
*
* The return value of the visitor may be used to control the traversal:
*   - `Promise`: Must resolve to one of the following values
*   - `undefined` (default): Do nothing and continue
*   - `visit.SKIP`: Do not visit the children of this node, continue with next
*     sibling
*   - `visit.BREAK`: Terminate traversal completely
*   - `visit.REMOVE`: Remove the current node, then continue with the next one
*   - `Node`: Replace the current node, then continue by visiting it
*   - `number`: While iterating the items of a sequence or map, set the index
*     of the next step. This is useful especially if the index of the current
*     node has changed.
*
* If `visitor` is a single function, it will be called with all values
* encountered in the tree, including e.g. `null` values. Alternatively,
* separate visitor functions may be defined for each `Map`, `Pair`, `Seq`,
* `Alias` and `Scalar` node. To define the same visitor function for more than
* one node type, use the `Collection` (map and seq), `Value` (map, seq & scalar)
* and `Node` (alias, map, seq & scalar) targets. Of all these, only the most
* specific defined one will be used for each node.
*/
async function visitAsync(node, visitor) {
	const visitor_ = initVisitor(visitor);
	if (isDocument(node)) {
		if (await visitAsync_(null, node.contents, visitor_, Object.freeze([node])) === REMOVE$1) node.contents = null;
	} else await visitAsync_(null, node, visitor_, Object.freeze([]));
}
/** Terminate visit traversal completely */
visitAsync.BREAK = BREAK$1;
/** Do not visit the children of the current node */
visitAsync.SKIP = SKIP$1;
/** Remove the current node */
visitAsync.REMOVE = REMOVE$1;
async function visitAsync_(key, node, visitor, path) {
	const ctrl = await callVisitor(key, node, visitor, path);
	if (isNode(ctrl) || isPair(ctrl)) {
		replaceNode(key, path, ctrl);
		return visitAsync_(key, ctrl, visitor, path);
	}
	if (typeof ctrl !== "symbol") {
		if (isCollection(node)) {
			path = Object.freeze(path.concat(node));
			for (let i = 0; i < node.items.length; ++i) {
				const ci = await visitAsync_(i, node.items[i], visitor, path);
				if (typeof ci === "number") i = ci - 1;
				else if (ci === BREAK$1) return BREAK$1;
				else if (ci === REMOVE$1) {
					node.items.splice(i, 1);
					i -= 1;
				}
			}
		} else if (isPair(node)) {
			path = Object.freeze(path.concat(node));
			const ck = await visitAsync_("key", node.key, visitor, path);
			if (ck === BREAK$1) return BREAK$1;
			else if (ck === REMOVE$1) node.key = null;
			const cv = await visitAsync_("value", node.value, visitor, path);
			if (cv === BREAK$1) return BREAK$1;
			else if (cv === REMOVE$1) node.value = null;
		}
	}
	return ctrl;
}
function initVisitor(visitor) {
	if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) return Object.assign({
		Alias: visitor.Node,
		Map: visitor.Node,
		Scalar: visitor.Node,
		Seq: visitor.Node
	}, visitor.Value && {
		Map: visitor.Value,
		Scalar: visitor.Value,
		Seq: visitor.Value
	}, visitor.Collection && {
		Map: visitor.Collection,
		Seq: visitor.Collection
	}, visitor);
	return visitor;
}
function callVisitor(key, node, visitor, path) {
	if (typeof visitor === "function") return visitor(key, node, path);
	if (isMap(node)) return visitor.Map?.(key, node, path);
	if (isSeq(node)) return visitor.Seq?.(key, node, path);
	if (isPair(node)) return visitor.Pair?.(key, node, path);
	if (isScalar(node)) return visitor.Scalar?.(key, node, path);
	if (isAlias(node)) return visitor.Alias?.(key, node, path);
}
function replaceNode(key, path, node) {
	const parent = path[path.length - 1];
	if (isCollection(parent)) parent.items[key] = node;
	else if (isPair(parent)) {
		if (key === "key") parent.key = node;
		else parent.value = node;
	} else if (isDocument(parent)) parent.contents = node;
	else {
		const pt = isAlias(parent) ? "alias" : "scalar";
		throw new Error(`Cannot replace node with ${pt} parent`);
	}
}
var escapeChars = {
	"!": "%21",
	",": "%2C",
	"[": "%5B",
	"]": "%5D",
	"{": "%7B",
	"}": "%7D"
};
var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
var Directives = class Directives {
	constructor(yaml, tags) {
		/**
		* The directives-end/doc-start marker `---`. If `null`, a marker may still be
		* included in the document's stringified representation.
		*/
		this.docStart = null;
		/** The doc-end marker `...`.  */
		this.docEnd = false;
		this.yaml = Object.assign({}, Directives.defaultYaml, yaml);
		this.tags = Object.assign({}, Directives.defaultTags, tags);
	}
	clone() {
		const copy = new Directives(this.yaml, this.tags);
		copy.docStart = this.docStart;
		return copy;
	}
	/**
	* During parsing, get a Directives instance for the current document and
	* update the stream state according to the current version's spec.
	*/
	atDocument() {
		const res = new Directives(this.yaml, this.tags);
		switch (this.yaml.version) {
			case "1.1":
				this.atNextDocument = true;
				break;
			case "1.2":
				this.atNextDocument = false;
				this.yaml = {
					explicit: Directives.defaultYaml.explicit,
					version: "1.2"
				};
				this.tags = Object.assign({}, Directives.defaultTags);
		}
		return res;
	}
	/**
	* @param onError - May be called even if the action was successful
	* @returns `true` on success
	*/
	add(line, onError) {
		if (this.atNextDocument) {
			this.yaml = {
				explicit: Directives.defaultYaml.explicit,
				version: "1.1"
			};
			this.tags = Object.assign({}, Directives.defaultTags);
			this.atNextDocument = false;
		}
		const parts = line.trim().split(/[ \t]+/);
		const name = parts.shift();
		switch (name) {
			case "%TAG": {
				if (parts.length !== 2) {
					onError(0, "%TAG directive should contain exactly two parts");
					if (parts.length < 2) return false;
				}
				const [handle, prefix] = parts;
				this.tags[handle] = prefix;
				return true;
			}
			case "%YAML": {
				this.yaml.explicit = true;
				if (parts.length !== 1) {
					onError(0, "%YAML directive should contain exactly one part");
					return false;
				}
				const [version] = parts;
				if (version === "1.1" || version === "1.2") {
					this.yaml.version = version;
					return true;
				} else {
					const isValid = /^\d+\.\d+$/.test(version);
					onError(6, `Unsupported YAML version ${version}`, isValid);
					return false;
				}
			}
			default:
				onError(0, `Unknown directive ${name}`, true);
				return false;
		}
	}
	/**
	* Resolves a tag, matching handles to those defined in %TAG directives.
	*
	* @returns Resolved tag, which may also be the non-specific tag `'!'` or a
	*   `'!local'` tag, or `null` if unresolvable.
	*/
	tagName(source, onError) {
		if (source === "!") return "!";
		if (source[0] !== "!") {
			onError(`Not a valid tag: ${source}`);
			return null;
		}
		if (source[1] === "<") {
			const verbatim = source.slice(2, -1);
			if (verbatim === "!" || verbatim === "!!") {
				onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
				return null;
			}
			if (source[source.length - 1] !== ">") onError("Verbatim tags must end with a >");
			return verbatim;
		}
		const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
		if (!suffix) onError(`The ${source} tag has no suffix`);
		const prefix = this.tags[handle];
		if (prefix) try {
			return prefix + decodeURIComponent(suffix);
		} catch (error) {
			onError(String(error));
			return null;
		}
		if (handle === "!") return source;
		onError(`Could not resolve tag: ${source}`);
		return null;
	}
	/**
	* Given a fully resolved tag, returns its printable string form,
	* taking into account current tag prefixes and defaults.
	*/
	tagString(tag) {
		for (const [handle, prefix] of Object.entries(this.tags)) if (tag.startsWith(prefix)) return handle + escapeTagName(tag.substring(prefix.length));
		return tag[0] === "!" ? tag : `!<${tag}>`;
	}
	toString(doc) {
		const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
		const tagEntries = Object.entries(this.tags);
		let tagNames;
		if (doc && tagEntries.length > 0 && isNode(doc.contents)) {
			const tags = {};
			visit$1(doc.contents, (_key, node) => {
				if (isNode(node) && node.tag) tags[node.tag] = true;
			});
			tagNames = Object.keys(tags);
		} else tagNames = [];
		for (const [handle, prefix] of tagEntries) {
			if (handle === "!!" && prefix === "tag:yaml.org,2002:") continue;
			if (!doc || tagNames.some((tn) => tn.startsWith(prefix))) lines.push(`%TAG ${handle} ${prefix}`);
		}
		return lines.join("\n");
	}
};
Directives.defaultYaml = {
	explicit: false,
	version: "1.2"
};
Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
/**
* Verify that the input string is a valid anchor.
*
* Will throw on errors.
*/
function anchorIsValid(anchor) {
	if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
		const msg = `Anchor must not contain whitespace or control characters: ${JSON.stringify(anchor)}`;
		throw new Error(msg);
	}
	return true;
}
function anchorNames(root) {
	const anchors = /* @__PURE__ */ new Set();
	visit$1(root, { Value(_key, node) {
		if (node.anchor) anchors.add(node.anchor);
	} });
	return anchors;
}
/** Find a new anchor name with the given `prefix` and a one-indexed suffix. */
function findNewAnchor(prefix, exclude) {
	for (let i = 1;; ++i) {
		const name = `${prefix}${i}`;
		if (!exclude.has(name)) return name;
	}
}
function createNodeAnchors(doc, prefix) {
	const aliasObjects = [];
	const sourceObjects = /* @__PURE__ */ new Map();
	let prevAnchors = null;
	return {
		onAnchor: (source) => {
			aliasObjects.push(source);
			prevAnchors ?? (prevAnchors = anchorNames(doc));
			const anchor = findNewAnchor(prefix, prevAnchors);
			prevAnchors.add(anchor);
			return anchor;
		},
		/**
		* With circular references, the source node is only resolved after all
		* of its child nodes are. This is why anchors are set only after all of
		* the nodes have been created.
		*/
		setAnchors: () => {
			for (const source of aliasObjects) {
				const ref = sourceObjects.get(source);
				if (typeof ref === "object" && ref.anchor && (isScalar(ref.node) || isCollection(ref.node))) ref.node.anchor = ref.anchor;
				else {
					const error = /* @__PURE__ */ new Error("Failed to resolve repeated object (this should not happen)");
					error.source = source;
					throw error;
				}
			}
		},
		sourceObjects
	};
}
/**
* Applies the JSON.parse reviver algorithm as defined in the ECMA-262 spec,
* in section 24.5.1.1 "Runtime Semantics: InternalizeJSONProperty" of the
* 2021 edition: https://tc39.es/ecma262/#sec-json.parse
*
* Includes extensions for handling Map and Set objects.
*/
function applyReviver(reviver, obj, key, val) {
	if (val && typeof val === "object") {
		if (Array.isArray(val)) for (let i = 0, len = val.length; i < len; ++i) {
			const v0 = val[i];
			const v1 = applyReviver(reviver, val, String(i), v0);
			if (v1 === void 0) delete val[i];
			else if (v1 !== v0) val[i] = v1;
		}
		else if (val instanceof Map) for (const k of Array.from(val.keys())) {
			const v0 = val.get(k);
			const v1 = applyReviver(reviver, val, k, v0);
			if (v1 === void 0) val.delete(k);
			else if (v1 !== v0) val.set(k, v1);
		}
		else if (val instanceof Set) for (const v0 of Array.from(val)) {
			const v1 = applyReviver(reviver, val, v0, v0);
			if (v1 === void 0) val.delete(v0);
			else if (v1 !== v0) {
				val.delete(v0);
				val.add(v1);
			}
		}
		else for (const [k, v0] of Object.entries(val)) {
			const v1 = applyReviver(reviver, val, k, v0);
			if (v1 === void 0) delete val[k];
			else if (v1 !== v0) val[k] = v1;
		}
	}
	return reviver.call(obj, key, val);
}
/**
* Recursively convert any node or its contents to native JavaScript
*
* @param value - The input value
* @param arg - If `value` defines a `toJSON()` method, use this
*   as its first argument
* @param ctx - Conversion context, originally set in Document#toJS(). If
*   `{ keep: true }` is not set, output should be suitable for JSON
*   stringification.
*/
function toJS(value, arg, ctx) {
	if (Array.isArray(value)) return value.map((v, i) => toJS(v, String(i), ctx));
	if (value && typeof value.toJSON === "function") {
		if (!ctx || !hasAnchor(value)) return value.toJSON(arg, ctx);
		const data = {
			aliasCount: 0,
			count: 1,
			res: void 0
		};
		ctx.anchors.set(value, data);
		ctx.onCreate = (res) => {
			data.res = res;
			delete ctx.onCreate;
		};
		const res = value.toJSON(arg, ctx);
		if (ctx.onCreate) ctx.onCreate(res);
		return res;
	}
	if (typeof value === "bigint" && !ctx?.keep) return Number(value);
	return value;
}
var NodeBase = class {
	constructor(type) {
		Object.defineProperty(this, NODE_TYPE, { value: type });
	}
	/** Create a copy of this node.  */
	clone() {
		const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
		if (this.range) copy.range = this.range.slice();
		return copy;
	}
	/** A plain JavaScript representation of this node. */
	toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
		if (!isDocument(doc)) throw new TypeError("A document argument is required");
		const ctx = {
			anchors: /* @__PURE__ */ new Map(),
			doc,
			keep: true,
			mapAsMap: mapAsMap === true,
			mapKeyWarned: false,
			maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
		};
		const res = toJS(this, "", ctx);
		if (typeof onAnchor === "function") for (const { count, res } of ctx.anchors.values()) onAnchor(res, count);
		return typeof reviver === "function" ? applyReviver(reviver, { "": res }, "", res) : res;
	}
};
var Alias = class extends NodeBase {
	constructor(source) {
		super(ALIAS);
		this.source = source;
		Object.defineProperty(this, "tag", { set() {
			throw new Error("Alias nodes cannot have tags");
		} });
	}
	/**
	* Resolve the value of this alias within `doc`, finding the last
	* instance of the `source` anchor before this node.
	*/
	resolve(doc, ctx) {
		if (ctx?.maxAliasCount === 0) throw new ReferenceError("Alias resolution is disabled");
		let nodes;
		if (ctx?.aliasResolveCache) nodes = ctx.aliasResolveCache;
		else {
			nodes = [];
			visit$1(doc, { Node: (_key, node) => {
				if (isAlias(node) || hasAnchor(node)) nodes.push(node);
			} });
			if (ctx) ctx.aliasResolveCache = nodes;
		}
		let found = void 0;
		for (const node of nodes) {
			if (node === this) break;
			if (node.anchor === this.source) found = node;
		}
		if (found && ctx) {
			const { anchors, doc, maxAliasCount } = ctx;
			let data = anchors.get(found);
			if (!data) {
				toJS(found, null, ctx);
				data = anchors.get(found);
			}
			/* istanbul ignore if */
			if (data?.res === void 0) throw new ReferenceError("This should not happen: Alias anchor was not resolved?");
			if (maxAliasCount >= 0) {
				data.count += 1;
				if (data.aliasCount === 0) data.aliasCount = getAliasCount(doc, found, anchors);
				if (data.count * data.aliasCount > maxAliasCount) throw new ReferenceError("Excessive alias count indicates a resource exhaustion attack");
			}
		}
		return found;
	}
	toJSON(_arg, ctx) {
		if (!ctx) return { source: this.source };
		const source = this.resolve(ctx.doc, ctx);
		if (!source) {
			const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
			throw new ReferenceError(msg);
		}
		return ctx.anchors.get(source).res;
	}
	toString(ctx, _onComment, _onChompKeep) {
		const src = `*${this.source}`;
		if (ctx) {
			anchorIsValid(this.source);
			if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
				const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
				throw new Error(msg);
			}
			if (ctx.implicitKey) return `${src} `;
		}
		return src;
	}
};
function getAliasCount(doc, node, anchors) {
	if (isAlias(node)) {
		const source = node.resolve(doc);
		const anchor = anchors && source && anchors.get(source);
		return anchor ? anchor.count * anchor.aliasCount : 0;
	} else if (isCollection(node)) {
		let count = 0;
		for (const item of node.items) {
			const c = getAliasCount(doc, item, anchors);
			if (c > count) count = c;
		}
		return count;
	} else if (isPair(node)) {
		const kc = getAliasCount(doc, node.key, anchors);
		const vc = getAliasCount(doc, node.value, anchors);
		return Math.max(kc, vc);
	}
	return 1;
}
var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
var Scalar = class extends NodeBase {
	constructor(value) {
		super(SCALAR$1);
		this.value = value;
	}
	toJSON(arg, ctx) {
		return ctx?.keep ? this.value : toJS(this.value, arg, ctx);
	}
	toString() {
		return String(this.value);
	}
};
Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
Scalar.PLAIN = "PLAIN";
Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
var defaultTagPrefix = "tag:yaml.org,2002:";
function findTagObject(value, tagName, tags) {
	if (tagName) {
		const match = tags.filter((t) => t.tag === tagName);
		const tagObj = match.find((t) => !t.format) ?? match[0];
		if (!tagObj) throw new Error(`Tag ${tagName} not found`);
		return tagObj;
	}
	return tags.find((t) => t.identify?.(value) && !t.format);
}
function createNode(value, tagName, ctx) {
	if (isDocument(value)) value = value.contents;
	if (isNode(value)) return value;
	if (isPair(value)) {
		const map = ctx.schema[MAP].createNode?.(ctx.schema, null, ctx);
		map.items.push(value);
		return map;
	}
	if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) value = value.valueOf();
	const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
	let ref = void 0;
	if (aliasDuplicateObjects && value && typeof value === "object") {
		ref = sourceObjects.get(value);
		if (ref) {
			ref.anchor ?? (ref.anchor = onAnchor(value));
			return new Alias(ref.anchor);
		} else {
			ref = {
				anchor: null,
				node: null
			};
			sourceObjects.set(value, ref);
		}
	}
	if (tagName?.startsWith("!!")) tagName = defaultTagPrefix + tagName.slice(2);
	let tagObj = findTagObject(value, tagName, schema.tags);
	if (!tagObj) {
		if (value && typeof value.toJSON === "function") value = value.toJSON();
		if (!value || typeof value !== "object") {
			const node = new Scalar(value);
			if (ref) ref.node = node;
			return node;
		}
		tagObj = value instanceof Map ? schema[MAP] : Symbol.iterator in Object(value) ? schema[SEQ] : schema[MAP];
	}
	if (onTagObj) {
		onTagObj(tagObj);
		delete ctx.onTagObj;
	}
	const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar(value);
	if (tagName) node.tag = tagName;
	else if (!tagObj.default) node.tag = tagObj.tag;
	if (ref) ref.node = node;
	return node;
}
function collectionFromPath(schema, path, value) {
	let v = value;
	for (let i = path.length - 1; i >= 0; --i) {
		const k = path[i];
		if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
			const a = [];
			a[k] = v;
			v = a;
		} else v = /* @__PURE__ */ new Map([[k, v]]);
	}
	return createNode(v, void 0, {
		aliasDuplicateObjects: false,
		keepUndefined: false,
		onAnchor: () => {
			throw new Error("This should not happen, please report a bug.");
		},
		schema,
		sourceObjects: /* @__PURE__ */ new Map()
	});
}
var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
var Collection = class extends NodeBase {
	constructor(type, schema) {
		super(type);
		Object.defineProperty(this, "schema", {
			value: schema,
			configurable: true,
			enumerable: false,
			writable: true
		});
	}
	/**
	* Create a copy of this collection.
	*
	* @param schema - If defined, overwrites the original's schema
	*/
	clone(schema) {
		const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
		if (schema) copy.schema = schema;
		copy.items = copy.items.map((it) => isNode(it) || isPair(it) ? it.clone(schema) : it);
		if (this.range) copy.range = this.range.slice();
		return copy;
	}
	/**
	* Adds a value to the collection. For `!!map` and `!!omap` the value must
	* be a Pair instance or a `{ key, value }` object, which may not have a key
	* that already exists in the map.
	*/
	addIn(path, value) {
		if (isEmptyPath(path)) this.add(value);
		else {
			const [key, ...rest] = path;
			const node = this.get(key, true);
			if (isCollection(node)) node.addIn(rest, value);
			else if (node === void 0 && this.schema) this.set(key, collectionFromPath(this.schema, rest, value));
			else throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
		}
	}
	/**
	* Removes a value from the collection.
	* @returns `true` if the item was found and removed.
	*/
	deleteIn(path) {
		const [key, ...rest] = path;
		if (rest.length === 0) return this.delete(key);
		const node = this.get(key, true);
		if (isCollection(node)) return node.deleteIn(rest);
		else throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
	}
	/**
	* Returns item at `key`, or `undefined` if not found. By default unwraps
	* scalar values from their surrounding node; to disable set `keepScalar` to
	* `true` (collections are always returned intact).
	*/
	getIn(path, keepScalar) {
		const [key, ...rest] = path;
		const node = this.get(key, true);
		if (rest.length === 0) return !keepScalar && isScalar(node) ? node.value : node;
		else return isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
	}
	hasAllNullValues(allowScalar) {
		return this.items.every((node) => {
			if (!isPair(node)) return false;
			const n = node.value;
			return n == null || allowScalar && isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
		});
	}
	/**
	* Checks if the collection includes a value with the key `key`.
	*/
	hasIn(path) {
		const [key, ...rest] = path;
		if (rest.length === 0) return this.has(key);
		const node = this.get(key, true);
		return isCollection(node) ? node.hasIn(rest) : false;
	}
	/**
	* Sets a value in this collection. For `!!set`, `value` needs to be a
	* boolean to add/remove the item from the set.
	*/
	setIn(path, value) {
		const [key, ...rest] = path;
		if (rest.length === 0) this.set(key, value);
		else {
			const node = this.get(key, true);
			if (isCollection(node)) node.setIn(rest, value);
			else if (node === void 0 && this.schema) this.set(key, collectionFromPath(this.schema, rest, value));
			else throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
		}
	}
};
/**
* Stringifies a comment.
*
* Empty comment lines are left empty,
* lines consisting of a single space are replaced by `#`,
* and all other lines are prefixed with a `#`.
*/
var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
function indentComment(comment, indent) {
	if (/^\n+$/.test(comment)) return comment.substring(1);
	return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
}
var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
var FOLD_FLOW = "flow";
var FOLD_BLOCK = "block";
var FOLD_QUOTED = "quoted";
/**
* Tries to keep input at up to `lineWidth` characters, splitting only on spaces
* not followed by newlines or spaces unless `mode` is `'quoted'`. Lines are
* terminated with `\n` and started with `indent`.
*/
function foldFlowLines(text, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
	if (!lineWidth || lineWidth < 0) return text;
	if (lineWidth < minContentWidth) minContentWidth = 0;
	const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
	if (text.length <= endStep) return text;
	const folds = [];
	const escapedFolds = {};
	let end = lineWidth - indent.length;
	if (typeof indentAtStart === "number") {
		if (indentAtStart > lineWidth - Math.max(2, minContentWidth)) folds.push(0);
		else end = lineWidth - indentAtStart;
	}
	let split = void 0;
	let prev = void 0;
	let overflow = false;
	let i = -1;
	let escStart = -1;
	let escEnd = -1;
	if (mode === "block") {
		i = consumeMoreIndentedLines(text, i, indent.length);
		if (i !== -1) end = i + endStep;
	}
	for (let ch; ch = text[i += 1];) {
		if (mode === "quoted" && ch === "\\") {
			escStart = i;
			switch (text[i + 1]) {
				case "x":
					i += 3;
					break;
				case "u":
					i += 5;
					break;
				case "U":
					i += 9;
					break;
				default: i += 1;
			}
			escEnd = i;
		}
		if (ch === "\n") {
			if (mode === "block") i = consumeMoreIndentedLines(text, i, indent.length);
			end = i + indent.length + endStep;
			split = void 0;
		} else {
			if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
				const next = text[i + 1];
				if (next && next !== " " && next !== "\n" && next !== "	") split = i;
			}
			if (i >= end) {
				if (split) {
					folds.push(split);
					end = split + endStep;
					split = void 0;
				} else if (mode === "quoted") {
					while (prev === " " || prev === "	") {
						prev = ch;
						ch = text[i += 1];
						overflow = true;
					}
					const j = i > escEnd + 1 ? i - 2 : escStart - 1;
					if (escapedFolds[j]) return text;
					folds.push(j);
					escapedFolds[j] = true;
					end = j + endStep;
					split = void 0;
				} else overflow = true;
			}
		}
		prev = ch;
	}
	if (overflow && onOverflow) onOverflow();
	if (folds.length === 0) return text;
	if (onFold) onFold();
	let res = text.slice(0, folds[0]);
	for (let i = 0; i < folds.length; ++i) {
		const fold = folds[i];
		const end = folds[i + 1] || text.length;
		if (fold === 0) res = `\n${indent}${text.slice(0, end)}`;
		else {
			if (mode === "quoted" && escapedFolds[fold]) res += `${text[fold]}\\`;
			res += `\n${indent}${text.slice(fold + 1, end)}`;
		}
	}
	return res;
}
/**
* Presumes `i + 1` is at the start of a line
* @returns index of last newline in more-indented block
*/
function consumeMoreIndentedLines(text, i, indent) {
	let end = i;
	let start = i + 1;
	let ch = text[start];
	while (ch === " " || ch === "	") if (i < start + indent) ch = text[++i];
	else {
		do
			ch = text[++i];
		while (ch && ch !== "\n");
		end = i;
		start = i + 1;
		ch = text[start];
	}
	return end;
}
var getFoldOptions = (ctx, isBlock) => ({
	indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
	lineWidth: ctx.options.lineWidth,
	minContentWidth: ctx.options.minContentWidth
});
var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
function lineLengthOverLimit(str, lineWidth, indentLength) {
	if (!lineWidth || lineWidth < 0) return false;
	const limit = lineWidth - indentLength;
	const strLen = str.length;
	if (strLen <= limit) return false;
	for (let i = 0, start = 0; i < strLen; ++i) if (str[i] === "\n") {
		if (i - start > limit) return true;
		start = i + 1;
		if (strLen - start <= limit) return false;
	}
	return true;
}
function doubleQuotedString(value, ctx) {
	const json = JSON.stringify(value);
	if (ctx.options.doubleQuotedAsJSON) return json;
	const { implicitKey } = ctx;
	const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
	const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
	let str = "";
	let start = 0;
	for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
		if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
			str += json.slice(start, i) + "\\ ";
			i += 1;
			start = i;
			ch = "\\";
		}
		if (ch === "\\") switch (json[i + 1]) {
			case "u":
				{
					str += json.slice(start, i);
					const code = json.substr(i + 2, 4);
					switch (code) {
						case "0000":
							str += "\\0";
							break;
						case "0007":
							str += "\\a";
							break;
						case "000b":
							str += "\\v";
							break;
						case "001b":
							str += "\\e";
							break;
						case "0085":
							str += "\\N";
							break;
						case "00a0":
							str += "\\_";
							break;
						case "2028":
							str += "\\L";
							break;
						case "2029":
							str += "\\P";
							break;
						default: if (code.substr(0, 2) === "00") str += "\\x" + code.substr(2);
						else str += json.substr(i, 6);
					}
					i += 5;
					start = i + 1;
				}
				break;
			case "n":
				if (implicitKey || json[i + 2] === "\"" || json.length < minMultiLineLength) i += 1;
				else {
					str += json.slice(start, i) + "\n\n";
					while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== "\"") {
						str += "\n";
						i += 2;
					}
					str += indent;
					if (json[i + 2] === " ") str += "\\";
					i += 1;
					start = i + 1;
				}
				break;
			default: i += 1;
		}
	}
	str = start ? str + json.slice(start) : json;
	return implicitKey ? str : foldFlowLines(str, indent, FOLD_QUOTED, getFoldOptions(ctx, false));
}
function singleQuotedString(value, ctx) {
	if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value)) return doubleQuotedString(value, ctx);
	const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
	const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&\n${indent}`) + "'";
	return ctx.implicitKey ? res : foldFlowLines(res, indent, FOLD_FLOW, getFoldOptions(ctx, false));
}
function quotedString(value, ctx) {
	const { singleQuote } = ctx.options;
	let qs;
	if (singleQuote === false) qs = doubleQuotedString;
	else {
		const hasDouble = value.includes("\"");
		const hasSingle = value.includes("'");
		if (hasDouble && !hasSingle) qs = singleQuotedString;
		else if (hasSingle && !hasDouble) qs = doubleQuotedString;
		else qs = singleQuote ? singleQuotedString : doubleQuotedString;
	}
	return qs(value, ctx);
}
var blockEndNewlines;
try {
	blockEndNewlines = /* @__PURE__ */ new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
} catch {
	blockEndNewlines = /\n+(?!\n|$)/g;
}
function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
	const { blockQuote, commentString, lineWidth } = ctx.options;
	if (!blockQuote || /\n[\t ]+$/.test(value)) return quotedString(value, ctx);
	const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
	const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.BLOCK_FOLDED ? false : type === Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
	if (!value) return literal ? "|\n" : ">\n";
	let chomp;
	let endStart;
	for (endStart = value.length; endStart > 0; --endStart) {
		const ch = value[endStart - 1];
		if (ch !== "\n" && ch !== "	" && ch !== " ") break;
	}
	let end = value.substring(endStart);
	const endNlPos = end.indexOf("\n");
	if (endNlPos === -1) chomp = "-";
	else if (value === end || endNlPos !== end.length - 1) {
		chomp = "+";
		if (onChompKeep) onChompKeep();
	} else chomp = "";
	if (end) {
		value = value.slice(0, -end.length);
		if (end[end.length - 1] === "\n") end = end.slice(0, -1);
		end = end.replace(blockEndNewlines, `$&${indent}`);
	}
	let startWithSpace = false;
	let startEnd;
	let startNlPos = -1;
	for (startEnd = 0; startEnd < value.length; ++startEnd) {
		const ch = value[startEnd];
		if (ch === " ") startWithSpace = true;
		else if (ch === "\n") startNlPos = startEnd;
		else break;
	}
	let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
	if (start) {
		value = value.substring(start.length);
		start = start.replace(/\n+/g, `$&${indent}`);
	}
	let header = (startWithSpace ? indent ? "2" : "1" : "") + chomp;
	if (comment) {
		header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
		if (onComment) onComment();
	}
	if (!literal) {
		const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
		let literalFallback = false;
		const foldOptions = getFoldOptions(ctx, true);
		if (blockQuote !== "folded" && type !== Scalar.BLOCK_FOLDED) foldOptions.onOverflow = () => {
			literalFallback = true;
		};
		const body = foldFlowLines(`${start}${foldedValue}${end}`, indent, FOLD_BLOCK, foldOptions);
		if (!literalFallback) return `>${header}\n${indent}${body}`;
	}
	value = value.replace(/\n+/g, `$&${indent}`);
	return `|${header}\n${indent}${start}${value}${end}`;
}
function plainString(item, ctx, onComment, onChompKeep) {
	const { type, value } = item;
	const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
	if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) return quotedString(value, ctx);
	if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
	if (!implicitKey && !inFlow && type !== Scalar.PLAIN && value.includes("\n")) return blockString(item, ctx, onComment, onChompKeep);
	if (containsDocumentMarker(value)) {
		if (indent === "") {
			ctx.forceBlockIndent = true;
			return blockString(item, ctx, onComment, onChompKeep);
		} else if (implicitKey && indent === indentStep) return quotedString(value, ctx);
	}
	const str = value.replace(/\n+/g, `$&\n${indent}`);
	if (actualString) {
		const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
		const { compat, tags } = ctx.doc.schema;
		if (tags.some(test) || compat?.some(test)) return quotedString(value, ctx);
	}
	return implicitKey ? str : foldFlowLines(str, indent, FOLD_FLOW, getFoldOptions(ctx, false));
}
function stringifyString(item, ctx, onComment, onChompKeep) {
	const { implicitKey, inFlow } = ctx;
	const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
	let { type } = item;
	if (type !== Scalar.QUOTE_DOUBLE) {
		if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value)) type = Scalar.QUOTE_DOUBLE;
	}
	const _stringify = (_type) => {
		switch (_type) {
			case Scalar.BLOCK_FOLDED:
			case Scalar.BLOCK_LITERAL: return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
			case Scalar.QUOTE_DOUBLE: return doubleQuotedString(ss.value, ctx);
			case Scalar.QUOTE_SINGLE: return singleQuotedString(ss.value, ctx);
			case Scalar.PLAIN: return plainString(ss, ctx, onComment, onChompKeep);
			default: return null;
		}
	};
	let res = _stringify(type);
	if (res === null) {
		const { defaultKeyType, defaultStringType } = ctx.options;
		const t = implicitKey && defaultKeyType || defaultStringType;
		res = _stringify(t);
		if (res === null) throw new Error(`Unsupported default string type ${t}`);
	}
	return res;
}
function createStringifyContext(doc, options) {
	const opt = Object.assign({
		blockQuote: true,
		commentString: stringifyComment,
		defaultKeyType: null,
		defaultStringType: "PLAIN",
		directives: null,
		doubleQuotedAsJSON: false,
		doubleQuotedMinMultiLineLength: 40,
		falseStr: "false",
		flowCollectionPadding: true,
		indentSeq: true,
		lineWidth: 80,
		minContentWidth: 20,
		nullStr: "null",
		simpleKeys: false,
		singleQuote: null,
		trailingComma: false,
		trueStr: "true",
		verifyAliasOrder: true
	}, doc.schema.toStringOptions, options);
	let inFlow;
	switch (opt.collectionStyle) {
		case "block":
			inFlow = false;
			break;
		case "flow":
			inFlow = true;
			break;
		default: inFlow = null;
	}
	return {
		anchors: /* @__PURE__ */ new Set(),
		doc,
		flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
		indent: "",
		indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
		inFlow,
		options: opt
	};
}
function getTagObject(tags, item) {
	if (item.tag) {
		const match = tags.filter((t) => t.tag === item.tag);
		if (match.length > 0) return match.find((t) => t.format === item.format) ?? match[0];
	}
	let tagObj = void 0;
	let obj;
	if (isScalar(item)) {
		obj = item.value;
		let match = tags.filter((t) => t.identify?.(obj));
		if (match.length > 1) {
			const testMatch = match.filter((t) => t.test);
			if (testMatch.length > 0) match = testMatch;
		}
		tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
	} else {
		obj = item;
		tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
	}
	if (!tagObj) {
		const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
		throw new Error(`Tag not resolved for ${name} value`);
	}
	return tagObj;
}
function stringifyProps(node, tagObj, { anchors, doc }) {
	if (!doc.directives) return "";
	const props = [];
	const anchor = (isScalar(node) || isCollection(node)) && node.anchor;
	if (anchor && anchorIsValid(anchor)) {
		anchors.add(anchor);
		props.push(`&${anchor}`);
	}
	const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
	if (tag) props.push(doc.directives.tagString(tag));
	return props.join(" ");
}
function stringify$1(item, ctx, onComment, onChompKeep) {
	if (isPair(item)) return item.toString(ctx, onComment, onChompKeep);
	if (isAlias(item)) {
		if (ctx.doc.directives) return item.toString(ctx);
		if (ctx.resolvedAliases?.has(item)) throw new TypeError(`Cannot stringify circular structure without alias nodes`);
		else {
			if (ctx.resolvedAliases) ctx.resolvedAliases.add(item);
			else ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
			item = item.resolve(ctx.doc);
		}
	}
	let tagObj = void 0;
	const node = isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
	tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
	const props = stringifyProps(node, tagObj, ctx);
	if (props.length > 0) ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
	const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : isScalar(node) ? stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
	if (!props) return str;
	return isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}\n${ctx.indent}${str}`;
}
function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
	const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
	let keyComment = isNode(key) && key.comment || null;
	if (simpleKeys) {
		if (keyComment) throw new Error("With simple keys, key nodes cannot have comments");
		if (isCollection(key) || !isNode(key) && typeof key === "object") throw new Error("With simple keys, collection cannot be used as a key value");
	}
	let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || isCollection(key) || (isScalar(key) ? key.type === Scalar.BLOCK_FOLDED || key.type === Scalar.BLOCK_LITERAL : typeof key === "object"));
	ctx = Object.assign({}, ctx, {
		allNullValues: false,
		implicitKey: !explicitKey && (simpleKeys || !allNullValues),
		indent: indent + indentStep
	});
	let keyCommentDone = false;
	let chompKeep = false;
	let str = stringify$1(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
	if (!explicitKey && !ctx.inFlow && str.length > 1024) {
		if (simpleKeys) throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
		explicitKey = true;
	}
	if (ctx.inFlow) {
		if (allNullValues || value == null) {
			if (keyCommentDone && onComment) onComment();
			return str === "" ? "?" : explicitKey ? `? ${str}` : str;
		}
	} else if (allNullValues && !simpleKeys || value == null && explicitKey) {
		str = `? ${str}`;
		if (keyComment && !keyCommentDone) str += lineComment(str, ctx.indent, commentString(keyComment));
		else if (chompKeep && onChompKeep) onChompKeep();
		return str;
	}
	if (keyCommentDone) keyComment = null;
	if (explicitKey) {
		if (keyComment) str += lineComment(str, ctx.indent, commentString(keyComment));
		str = `? ${str}\n${indent}:`;
	} else {
		str = `${str}:`;
		if (keyComment) str += lineComment(str, ctx.indent, commentString(keyComment));
	}
	let vsb, vcb, valueComment;
	if (isNode(value)) {
		vsb = !!value.spaceBefore;
		vcb = value.commentBefore;
		valueComment = value.comment;
	} else {
		vsb = false;
		vcb = null;
		valueComment = null;
		if (value && typeof value === "object") value = doc.createNode(value);
	}
	ctx.implicitKey = false;
	if (!explicitKey && !keyComment && isScalar(value)) ctx.indentAtStart = str.length + 1;
	chompKeep = false;
	if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && isSeq(value) && !value.flow && !value.tag && !value.anchor) ctx.indent = ctx.indent.substring(2);
	let valueCommentDone = false;
	const valueStr = stringify$1(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
	let ws = " ";
	if (keyComment || vsb || vcb) {
		ws = vsb ? "\n" : "";
		if (vcb) {
			const cs = commentString(vcb);
			ws += `\n${indentComment(cs, ctx.indent)}`;
		}
		if (valueStr === "" && !ctx.inFlow) {
			if (ws === "\n" && valueComment) ws = "\n\n";
		} else ws += `\n${ctx.indent}`;
	} else if (!explicitKey && isCollection(value)) {
		const vs0 = valueStr[0];
		const nl0 = valueStr.indexOf("\n");
		const hasNewline = nl0 !== -1;
		const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
		if (hasNewline || !flow) {
			let hasPropsLine = false;
			if (hasNewline && (vs0 === "&" || vs0 === "!")) {
				let sp0 = valueStr.indexOf(" ");
				if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") sp0 = valueStr.indexOf(" ", sp0 + 1);
				if (sp0 === -1 || nl0 < sp0) hasPropsLine = true;
			}
			if (!hasPropsLine) ws = `\n${ctx.indent}`;
		}
	} else if (valueStr === "" || valueStr[0] === "\n") ws = "";
	str += ws + valueStr;
	if (ctx.inFlow) {
		if (valueCommentDone && onComment) onComment();
	} else if (valueComment && !valueCommentDone) str += lineComment(str, ctx.indent, commentString(valueComment));
	else if (chompKeep && onChompKeep) onChompKeep();
	return str;
}
function warn(logLevel, warning) {
	if (logLevel === "debug" || logLevel === "warn") console.warn(warning);
}
var MERGE_KEY = "<<";
var merge = {
	identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
	default: "key",
	tag: "tag:yaml.org,2002:merge",
	test: /^<<$/,
	resolve: () => Object.assign(new Scalar(Symbol(MERGE_KEY)), { addToJSMap: addMergeToJSMap }),
	stringify: () => MERGE_KEY
};
var isMergeKey = (ctx, key) => (merge.identify(key) || isScalar(key) && (!key.type || key.type === Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
function addMergeToJSMap(ctx, map, value) {
	const source = resolveAliasValue(ctx, value);
	if (isSeq(source)) for (const it of source.items) mergeValue(ctx, map, it);
	else if (Array.isArray(source)) for (const it of source) mergeValue(ctx, map, it);
	else mergeValue(ctx, map, source);
}
function mergeValue(ctx, map, value) {
	const source = resolveAliasValue(ctx, value);
	if (!isMap(source)) throw new Error("Merge sources must be maps or map aliases");
	const srcMap = source.toJSON(null, ctx, Map);
	for (const [key, value] of srcMap) if (map instanceof Map) {
		if (!map.has(key)) map.set(key, value);
	} else if (map instanceof Set) map.add(key);
	else if (!Object.prototype.hasOwnProperty.call(map, key)) Object.defineProperty(map, key, {
		value,
		writable: true,
		enumerable: true,
		configurable: true
	});
	return map;
}
function resolveAliasValue(ctx, value) {
	return ctx && isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
}
function addPairToJSMap(ctx, map, { key, value }) {
	if (isNode(key) && key.addToJSMap) key.addToJSMap(ctx, map, value);
	else if (isMergeKey(ctx, key)) addMergeToJSMap(ctx, map, value);
	else {
		const jsKey = toJS(key, "", ctx);
		if (map instanceof Map) map.set(jsKey, toJS(value, jsKey, ctx));
		else if (map instanceof Set) map.add(jsKey);
		else {
			const stringKey = stringifyKey(key, jsKey, ctx);
			const jsValue = toJS(value, stringKey, ctx);
			if (stringKey in map) Object.defineProperty(map, stringKey, {
				value: jsValue,
				writable: true,
				enumerable: true,
				configurable: true
			});
			else map[stringKey] = jsValue;
		}
	}
	return map;
}
function stringifyKey(key, jsKey, ctx) {
	if (jsKey === null) return "";
	if (typeof jsKey !== "object") return String(jsKey);
	if (isNode(key) && ctx?.doc) {
		const strCtx = createStringifyContext(ctx.doc, {});
		strCtx.anchors = /* @__PURE__ */ new Set();
		for (const node of ctx.anchors.keys()) strCtx.anchors.add(node.anchor);
		strCtx.inFlow = true;
		strCtx.inStringifyKey = true;
		const strKey = key.toString(strCtx);
		if (!ctx.mapKeyWarned) {
			let jsonStr = JSON.stringify(strKey);
			if (jsonStr.length > 40) jsonStr = jsonStr.substring(0, 36) + "...\"";
			warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
			ctx.mapKeyWarned = true;
		}
		return strKey;
	}
	return JSON.stringify(jsKey);
}
function createPair(key, value, ctx) {
	return new Pair(createNode(key, void 0, ctx), createNode(value, void 0, ctx));
}
var Pair = class Pair {
	constructor(key, value = null) {
		Object.defineProperty(this, NODE_TYPE, { value: PAIR });
		this.key = key;
		this.value = value;
	}
	clone(schema) {
		let { key, value } = this;
		if (isNode(key)) key = key.clone(schema);
		if (isNode(value)) value = value.clone(schema);
		return new Pair(key, value);
	}
	toJSON(_, ctx) {
		return addPairToJSMap(ctx, ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {}, this);
	}
	toString(ctx, onComment, onChompKeep) {
		return ctx?.doc ? stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
	}
};
function stringifyCollection(collection, ctx, options) {
	return (ctx.inFlow ?? collection.flow ? stringifyFlowCollection : stringifyBlockCollection)(collection, ctx, options);
}
function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
	const { indent, options: { commentString } } = ctx;
	const itemCtx = Object.assign({}, ctx, {
		indent: itemIndent,
		type: null
	});
	let chompKeep = false;
	const lines = [];
	for (let i = 0; i < items.length; ++i) {
		const item = items[i];
		let comment = null;
		if (isNode(item)) {
			if (!chompKeep && item.spaceBefore) lines.push("");
			addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
			if (item.comment) comment = item.comment;
		} else if (isPair(item)) {
			const ik = isNode(item.key) ? item.key : null;
			if (ik) {
				if (!chompKeep && ik.spaceBefore) lines.push("");
				addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
			}
		}
		chompKeep = false;
		let str = stringify$1(item, itemCtx, () => comment = null, () => chompKeep = true);
		if (comment) str += lineComment(str, itemIndent, commentString(comment));
		if (chompKeep && comment) chompKeep = false;
		lines.push(blockItemPrefix + str);
	}
	let str;
	if (lines.length === 0) str = flowChars.start + flowChars.end;
	else {
		str = lines[0];
		for (let i = 1; i < lines.length; ++i) {
			const line = lines[i];
			str += line ? `\n${indent}${line}` : "\n";
		}
	}
	if (comment) {
		str += "\n" + indentComment(commentString(comment), indent);
		if (onComment) onComment();
	} else if (chompKeep && onChompKeep) onChompKeep();
	return str;
}
function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
	const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
	itemIndent += indentStep;
	const itemCtx = Object.assign({}, ctx, {
		indent: itemIndent,
		inFlow: true,
		type: null
	});
	let reqNewline = false;
	let linesAtValue = 0;
	const lines = [];
	for (let i = 0; i < items.length; ++i) {
		const item = items[i];
		let comment = null;
		if (isNode(item)) {
			if (item.spaceBefore) lines.push("");
			addCommentBefore(ctx, lines, item.commentBefore, false);
			if (item.comment) comment = item.comment;
		} else if (isPair(item)) {
			const ik = isNode(item.key) ? item.key : null;
			if (ik) {
				if (ik.spaceBefore) lines.push("");
				addCommentBefore(ctx, lines, ik.commentBefore, false);
				if (ik.comment) reqNewline = true;
			}
			const iv = isNode(item.value) ? item.value : null;
			if (iv) {
				if (iv.comment) comment = iv.comment;
				if (iv.commentBefore) reqNewline = true;
			} else if (item.value == null && ik?.comment) comment = ik.comment;
		}
		if (comment) reqNewline = true;
		let str = stringify$1(item, itemCtx, () => comment = null);
		reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
		if (i < items.length - 1) str += ",";
		else if (ctx.options.trailingComma) {
			if (ctx.options.lineWidth > 0) reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
			if (reqNewline) str += ",";
		}
		if (comment) str += lineComment(str, itemIndent, commentString(comment));
		lines.push(str);
		linesAtValue = lines.length;
	}
	const { start, end } = flowChars;
	if (lines.length === 0) return start + end;
	else {
		if (!reqNewline) {
			const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
			reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
		}
		if (reqNewline) {
			let str = start;
			for (const line of lines) str += line ? `\n${indentStep}${indent}${line}` : "\n";
			return `${str}\n${indent}${end}`;
		} else return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
	}
}
function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
	if (comment && chompKeep) comment = comment.replace(/^\n+/, "");
	if (comment) {
		const ic = indentComment(commentString(comment), indent);
		lines.push(ic.trimStart());
	}
}
function findPair(items, key) {
	const k = isScalar(key) ? key.value : key;
	for (const it of items) if (isPair(it)) {
		if (it.key === key || it.key === k) return it;
		if (isScalar(it.key) && it.key.value === k) return it;
	}
}
var YAMLMap = class extends Collection {
	static get tagName() {
		return "tag:yaml.org,2002:map";
	}
	constructor(schema) {
		super(MAP, schema);
		this.items = [];
	}
	/**
	* A generic collection parsing method that can be extended
	* to other node classes that inherit from YAMLMap
	*/
	static from(schema, obj, ctx) {
		const { keepUndefined, replacer } = ctx;
		const map = new this(schema);
		const add = (key, value) => {
			if (typeof replacer === "function") value = replacer.call(obj, key, value);
			else if (Array.isArray(replacer) && !replacer.includes(key)) return;
			if (value !== void 0 || keepUndefined) map.items.push(createPair(key, value, ctx));
		};
		if (obj instanceof Map) for (const [key, value] of obj) add(key, value);
		else if (obj && typeof obj === "object") for (const key of Object.keys(obj)) add(key, obj[key]);
		if (typeof schema.sortMapEntries === "function") map.items.sort(schema.sortMapEntries);
		return map;
	}
	/**
	* Adds a value to the collection.
	*
	* @param overwrite - If not set `true`, using a key that is already in the
	*   collection will throw. Otherwise, overwrites the previous value.
	*/
	add(pair, overwrite) {
		let _pair;
		if (isPair(pair)) _pair = pair;
		else if (!pair || typeof pair !== "object" || !("key" in pair)) _pair = new Pair(pair, pair?.value);
		else _pair = new Pair(pair.key, pair.value);
		const prev = findPair(this.items, _pair.key);
		const sortEntries = this.schema?.sortMapEntries;
		if (prev) {
			if (!overwrite) throw new Error(`Key ${_pair.key} already set`);
			if (isScalar(prev.value) && isScalarValue(_pair.value)) prev.value.value = _pair.value;
			else prev.value = _pair.value;
		} else if (sortEntries) {
			const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
			if (i === -1) this.items.push(_pair);
			else this.items.splice(i, 0, _pair);
		} else this.items.push(_pair);
	}
	delete(key) {
		const it = findPair(this.items, key);
		if (!it) return false;
		return this.items.splice(this.items.indexOf(it), 1).length > 0;
	}
	get(key, keepScalar) {
		const node = findPair(this.items, key)?.value;
		return (!keepScalar && isScalar(node) ? node.value : node) ?? void 0;
	}
	has(key) {
		return !!findPair(this.items, key);
	}
	set(key, value) {
		this.add(new Pair(key, value), true);
	}
	/**
	* @param ctx - Conversion context, originally set in Document#toJS()
	* @param {Class} Type - If set, forces the returned collection type
	* @returns Instance of Type, Map, or Object
	*/
	toJSON(_, ctx, Type) {
		const map = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
		if (ctx?.onCreate) ctx.onCreate(map);
		for (const item of this.items) addPairToJSMap(ctx, map, item);
		return map;
	}
	toString(ctx, onComment, onChompKeep) {
		if (!ctx) return JSON.stringify(this);
		for (const item of this.items) if (!isPair(item)) throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
		if (!ctx.allNullValues && this.hasAllNullValues(false)) ctx = Object.assign({}, ctx, { allNullValues: true });
		return stringifyCollection(this, ctx, {
			blockItemPrefix: "",
			flowChars: {
				start: "{",
				end: "}"
			},
			itemIndent: ctx.indent || "",
			onChompKeep,
			onComment
		});
	}
};
var map = {
	collection: "map",
	default: true,
	nodeClass: YAMLMap,
	tag: "tag:yaml.org,2002:map",
	resolve(map, onError) {
		if (!isMap(map)) onError("Expected a mapping for this tag");
		return map;
	},
	createNode: (schema, obj, ctx) => YAMLMap.from(schema, obj, ctx)
};
var YAMLSeq = class extends Collection {
	static get tagName() {
		return "tag:yaml.org,2002:seq";
	}
	constructor(schema) {
		super(SEQ, schema);
		this.items = [];
	}
	add(value) {
		this.items.push(value);
	}
	/**
	* Removes a value from the collection.
	*
	* `key` must contain a representation of an integer for this to succeed.
	* It may be wrapped in a `Scalar`.
	*
	* @returns `true` if the item was found and removed.
	*/
	delete(key) {
		const idx = asItemIndex(key);
		if (typeof idx !== "number") return false;
		return this.items.splice(idx, 1).length > 0;
	}
	get(key, keepScalar) {
		const idx = asItemIndex(key);
		if (typeof idx !== "number") return void 0;
		const it = this.items[idx];
		return !keepScalar && isScalar(it) ? it.value : it;
	}
	/**
	* Checks if the collection includes a value with the key `key`.
	*
	* `key` must contain a representation of an integer for this to succeed.
	* It may be wrapped in a `Scalar`.
	*/
	has(key) {
		const idx = asItemIndex(key);
		return typeof idx === "number" && idx < this.items.length;
	}
	/**
	* Sets a value in this collection. For `!!set`, `value` needs to be a
	* boolean to add/remove the item from the set.
	*
	* If `key` does not contain a representation of an integer, this will throw.
	* It may be wrapped in a `Scalar`.
	*/
	set(key, value) {
		const idx = asItemIndex(key);
		if (typeof idx !== "number") throw new Error(`Expected a valid index, not ${key}.`);
		const prev = this.items[idx];
		if (isScalar(prev) && isScalarValue(value)) prev.value = value;
		else this.items[idx] = value;
	}
	toJSON(_, ctx) {
		const seq = [];
		if (ctx?.onCreate) ctx.onCreate(seq);
		let i = 0;
		for (const item of this.items) seq.push(toJS(item, String(i++), ctx));
		return seq;
	}
	toString(ctx, onComment, onChompKeep) {
		if (!ctx) return JSON.stringify(this);
		return stringifyCollection(this, ctx, {
			blockItemPrefix: "- ",
			flowChars: {
				start: "[",
				end: "]"
			},
			itemIndent: (ctx.indent || "") + "  ",
			onChompKeep,
			onComment
		});
	}
	static from(schema, obj, ctx) {
		const { replacer } = ctx;
		const seq = new this(schema);
		if (obj && Symbol.iterator in Object(obj)) {
			let i = 0;
			for (let it of obj) {
				if (typeof replacer === "function") {
					const key = obj instanceof Set ? it : String(i++);
					it = replacer.call(obj, key, it);
				}
				seq.items.push(createNode(it, void 0, ctx));
			}
		}
		return seq;
	}
};
function asItemIndex(key) {
	let idx = isScalar(key) ? key.value : key;
	if (idx && typeof idx === "string") idx = Number(idx);
	return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
}
var seq = {
	collection: "seq",
	default: true,
	nodeClass: YAMLSeq,
	tag: "tag:yaml.org,2002:seq",
	resolve(seq, onError) {
		if (!isSeq(seq)) onError("Expected a sequence for this tag");
		return seq;
	},
	createNode: (schema, obj, ctx) => YAMLSeq.from(schema, obj, ctx)
};
var string = {
	identify: (value) => typeof value === "string",
	default: true,
	tag: "tag:yaml.org,2002:str",
	resolve: (str) => str,
	stringify(item, ctx, onComment, onChompKeep) {
		ctx = Object.assign({ actualString: true }, ctx);
		return stringifyString(item, ctx, onComment, onChompKeep);
	}
};
var nullTag = {
	identify: (value) => value == null,
	createNode: () => new Scalar(null),
	default: true,
	tag: "tag:yaml.org,2002:null",
	test: /^(?:~|[Nn]ull|NULL)?$/,
	resolve: () => new Scalar(null),
	stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
};
var boolTag = {
	identify: (value) => typeof value === "boolean",
	default: true,
	tag: "tag:yaml.org,2002:bool",
	test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
	resolve: (str) => new Scalar(str[0] === "t" || str[0] === "T"),
	stringify({ source, value }, ctx) {
		if (source && boolTag.test.test(source)) {
			if (value === (source[0] === "t" || source[0] === "T")) return source;
		}
		return value ? ctx.options.trueStr : ctx.options.falseStr;
	}
};
function stringifyNumber({ format, minFractionDigits, tag, value }) {
	if (typeof value === "bigint") return String(value);
	const num = typeof value === "number" ? value : Number(value);
	if (!isFinite(num)) return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
	let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
	if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
		let i = n.indexOf(".");
		if (i < 0) {
			i = n.length;
			n += ".";
		}
		let d = minFractionDigits - (n.length - i - 1);
		while (d-- > 0) n += "0";
	}
	return n;
}
var floatNaN$1 = {
	identify: (value) => typeof value === "number",
	default: true,
	tag: "tag:yaml.org,2002:float",
	test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
	resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
	stringify: stringifyNumber
};
var floatExp$1 = {
	identify: (value) => typeof value === "number",
	default: true,
	tag: "tag:yaml.org,2002:float",
	format: "EXP",
	test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
	resolve: (str) => parseFloat(str),
	stringify(node) {
		const num = Number(node.value);
		return isFinite(num) ? num.toExponential() : stringifyNumber(node);
	}
};
var float$1 = {
	identify: (value) => typeof value === "number",
	default: true,
	tag: "tag:yaml.org,2002:float",
	test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
	resolve(str) {
		const node = new Scalar(parseFloat(str));
		const dot = str.indexOf(".");
		if (dot !== -1 && str[str.length - 1] === "0") node.minFractionDigits = str.length - dot - 1;
		return node;
	},
	stringify: stringifyNumber
};
var intIdentify$2 = (value) => typeof value === "bigint" || Number.isInteger(value);
var intResolve$1 = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
function intStringify$1(node, radix, prefix) {
	const { value } = node;
	if (intIdentify$2(value) && value >= 0) return prefix + value.toString(radix);
	return stringifyNumber(node);
}
var intOct$1 = {
	identify: (value) => intIdentify$2(value) && value >= 0,
	default: true,
	tag: "tag:yaml.org,2002:int",
	format: "OCT",
	test: /^0o[0-7]+$/,
	resolve: (str, _onError, opt) => intResolve$1(str, 2, 8, opt),
	stringify: (node) => intStringify$1(node, 8, "0o")
};
var int$1 = {
	identify: intIdentify$2,
	default: true,
	tag: "tag:yaml.org,2002:int",
	test: /^[-+]?[0-9]+$/,
	resolve: (str, _onError, opt) => intResolve$1(str, 0, 10, opt),
	stringify: stringifyNumber
};
var intHex$1 = {
	identify: (value) => intIdentify$2(value) && value >= 0,
	default: true,
	tag: "tag:yaml.org,2002:int",
	format: "HEX",
	test: /^0x[0-9a-fA-F]+$/,
	resolve: (str, _onError, opt) => intResolve$1(str, 2, 16, opt),
	stringify: (node) => intStringify$1(node, 16, "0x")
};
var schema$2 = [
	map,
	seq,
	string,
	nullTag,
	boolTag,
	intOct$1,
	int$1,
	intHex$1,
	floatNaN$1,
	floatExp$1,
	float$1
];
function intIdentify$1(value) {
	return typeof value === "bigint" || Number.isInteger(value);
}
var stringifyJSON = ({ value }) => JSON.stringify(value);
var jsonScalars = [
	{
		identify: (value) => typeof value === "string",
		default: true,
		tag: "tag:yaml.org,2002:str",
		resolve: (str) => str,
		stringify: stringifyJSON
	},
	{
		identify: (value) => value == null,
		createNode: () => new Scalar(null),
		default: true,
		tag: "tag:yaml.org,2002:null",
		test: /^null$/,
		resolve: () => null,
		stringify: stringifyJSON
	},
	{
		identify: (value) => typeof value === "boolean",
		default: true,
		tag: "tag:yaml.org,2002:bool",
		test: /^true$|^false$/,
		resolve: (str) => str === "true",
		stringify: stringifyJSON
	},
	{
		identify: intIdentify$1,
		default: true,
		tag: "tag:yaml.org,2002:int",
		test: /^-?(?:0|[1-9][0-9]*)$/,
		resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
		stringify: ({ value }) => intIdentify$1(value) ? value.toString() : JSON.stringify(value)
	},
	{
		identify: (value) => typeof value === "number",
		default: true,
		tag: "tag:yaml.org,2002:float",
		test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
		resolve: (str) => parseFloat(str),
		stringify: stringifyJSON
	}
];
var schema$1 = [map, seq].concat(jsonScalars, {
	default: true,
	tag: "",
	test: /^/,
	resolve(str, onError) {
		onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
		return str;
	}
});
var binary = {
	identify: (value) => value instanceof Uint8Array,
	default: false,
	tag: "tag:yaml.org,2002:binary",
	/**
	* Returns a Buffer in node and an Uint8Array in browsers
	*
	* To use the resulting buffer as an image, you'll want to do something like:
	*
	*   const blob = new Blob([buffer], { type: 'image/jpeg' })
	*   document.querySelector('#photo').src = URL.createObjectURL(blob)
	*/
	resolve(src, onError) {
		if (typeof atob === "function") {
			const str = atob(src.replace(/[\n\r]/g, ""));
			const buffer = new Uint8Array(str.length);
			for (let i = 0; i < str.length; ++i) buffer[i] = str.charCodeAt(i);
			return buffer;
		} else {
			onError("This environment does not support reading binary tags; either Buffer or atob is required");
			return src;
		}
	},
	stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
		if (!value) return "";
		const buf = value;
		let str;
		if (typeof btoa === "function") {
			let s = "";
			for (let i = 0; i < buf.length; ++i) s += String.fromCharCode(buf[i]);
			str = btoa(s);
		} else throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
		type ?? (type = Scalar.BLOCK_LITERAL);
		if (type !== Scalar.QUOTE_DOUBLE) {
			const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
			const n = Math.ceil(str.length / lineWidth);
			const lines = new Array(n);
			for (let i = 0, o = 0; i < n; ++i, o += lineWidth) lines[i] = str.substr(o, lineWidth);
			str = lines.join(type === Scalar.BLOCK_LITERAL ? "\n" : " ");
		}
		return stringifyString({
			comment,
			type,
			value: str
		}, ctx, onComment, onChompKeep);
	}
};
function resolvePairs(seq, onError) {
	if (isSeq(seq)) for (let i = 0; i < seq.items.length; ++i) {
		let item = seq.items[i];
		if (isPair(item)) continue;
		else if (isMap(item)) {
			if (item.items.length > 1) onError("Each pair must have its own sequence indicator");
			const pair = item.items[0] || new Pair(new Scalar(null));
			if (item.commentBefore) pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}\n${pair.key.commentBefore}` : item.commentBefore;
			if (item.comment) {
				const cn = pair.value ?? pair.key;
				cn.comment = cn.comment ? `${item.comment}\n${cn.comment}` : item.comment;
			}
			item = pair;
		}
		seq.items[i] = isPair(item) ? item : new Pair(item);
	}
	else onError("Expected a sequence for this tag");
	return seq;
}
function createPairs(schema, iterable, ctx) {
	const { replacer } = ctx;
	const pairs = new YAMLSeq(schema);
	pairs.tag = "tag:yaml.org,2002:pairs";
	let i = 0;
	if (iterable && Symbol.iterator in Object(iterable)) for (let it of iterable) {
		if (typeof replacer === "function") it = replacer.call(iterable, String(i++), it);
		let key, value;
		if (Array.isArray(it)) {
			if (it.length === 2) {
				key = it[0];
				value = it[1];
			} else throw new TypeError(`Expected [key, value] tuple: ${it}`);
		} else if (it && it instanceof Object) {
			const keys = Object.keys(it);
			if (keys.length === 1) {
				key = keys[0];
				value = it[key];
			} else throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
		} else key = it;
		pairs.items.push(createPair(key, value, ctx));
	}
	return pairs;
}
var pairs = {
	collection: "seq",
	default: false,
	tag: "tag:yaml.org,2002:pairs",
	resolve: resolvePairs,
	createNode: createPairs
};
var YAMLOMap = class YAMLOMap extends YAMLSeq {
	constructor() {
		super();
		this.add = YAMLMap.prototype.add.bind(this);
		this.delete = YAMLMap.prototype.delete.bind(this);
		this.get = YAMLMap.prototype.get.bind(this);
		this.has = YAMLMap.prototype.has.bind(this);
		this.set = YAMLMap.prototype.set.bind(this);
		this.tag = YAMLOMap.tag;
	}
	/**
	* If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
	* but TypeScript won't allow widening the signature of a child method.
	*/
	toJSON(_, ctx) {
		if (!ctx) return super.toJSON(_);
		const map = /* @__PURE__ */ new Map();
		if (ctx?.onCreate) ctx.onCreate(map);
		for (const pair of this.items) {
			let key, value;
			if (isPair(pair)) {
				key = toJS(pair.key, "", ctx);
				value = toJS(pair.value, key, ctx);
			} else key = toJS(pair, "", ctx);
			if (map.has(key)) throw new Error("Ordered maps must not include duplicate keys");
			map.set(key, value);
		}
		return map;
	}
	static from(schema, iterable, ctx) {
		const pairs = createPairs(schema, iterable, ctx);
		const omap = new this();
		omap.items = pairs.items;
		return omap;
	}
};
YAMLOMap.tag = "tag:yaml.org,2002:omap";
var omap = {
	collection: "seq",
	identify: (value) => value instanceof Map,
	nodeClass: YAMLOMap,
	default: false,
	tag: "tag:yaml.org,2002:omap",
	resolve(seq, onError) {
		const pairs = resolvePairs(seq, onError);
		const seenKeys = [];
		for (const { key } of pairs.items) if (isScalar(key)) {
			if (seenKeys.includes(key.value)) onError(`Ordered maps must not include duplicate keys: ${key.value}`);
			else seenKeys.push(key.value);
		}
		return Object.assign(new YAMLOMap(), pairs);
	},
	createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
};
function boolStringify({ value, source }, ctx) {
	if (source && (value ? trueTag : falseTag).test.test(source)) return source;
	return value ? ctx.options.trueStr : ctx.options.falseStr;
}
var trueTag = {
	identify: (value) => value === true,
	default: true,
	tag: "tag:yaml.org,2002:bool",
	test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
	resolve: () => new Scalar(true),
	stringify: boolStringify
};
var falseTag = {
	identify: (value) => value === false,
	default: true,
	tag: "tag:yaml.org,2002:bool",
	test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
	resolve: () => new Scalar(false),
	stringify: boolStringify
};
var floatNaN = {
	identify: (value) => typeof value === "number",
	default: true,
	tag: "tag:yaml.org,2002:float",
	test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
	resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
	stringify: stringifyNumber
};
var floatExp = {
	identify: (value) => typeof value === "number",
	default: true,
	tag: "tag:yaml.org,2002:float",
	format: "EXP",
	test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
	resolve: (str) => parseFloat(str.replace(/_/g, "")),
	stringify(node) {
		const num = Number(node.value);
		return isFinite(num) ? num.toExponential() : stringifyNumber(node);
	}
};
var float = {
	identify: (value) => typeof value === "number",
	default: true,
	tag: "tag:yaml.org,2002:float",
	test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
	resolve(str) {
		const node = new Scalar(parseFloat(str.replace(/_/g, "")));
		const dot = str.indexOf(".");
		if (dot !== -1) {
			const f = str.substring(dot + 1).replace(/_/g, "");
			if (f[f.length - 1] === "0") node.minFractionDigits = f.length;
		}
		return node;
	},
	stringify: stringifyNumber
};
var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
function intResolve(str, offset, radix, { intAsBigInt }) {
	const sign = str[0];
	if (sign === "-" || sign === "+") offset += 1;
	str = str.substring(offset).replace(/_/g, "");
	if (intAsBigInt) {
		switch (radix) {
			case 2:
				str = `0b${str}`;
				break;
			case 8:
				str = `0o${str}`;
				break;
			case 16: str = `0x${str}`;
		}
		const n = BigInt(str);
		return sign === "-" ? BigInt(-1) * n : n;
	}
	const n = parseInt(str, radix);
	return sign === "-" ? -1 * n : n;
}
function intStringify(node, radix, prefix) {
	const { value } = node;
	if (intIdentify(value)) {
		const str = value.toString(radix);
		return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
	}
	return stringifyNumber(node);
}
var intBin = {
	identify: intIdentify,
	default: true,
	tag: "tag:yaml.org,2002:int",
	format: "BIN",
	test: /^[-+]?0b[0-1_]+$/,
	resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
	stringify: (node) => intStringify(node, 2, "0b")
};
var intOct = {
	identify: intIdentify,
	default: true,
	tag: "tag:yaml.org,2002:int",
	format: "OCT",
	test: /^[-+]?0[0-7_]+$/,
	resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
	stringify: (node) => intStringify(node, 8, "0")
};
var int = {
	identify: intIdentify,
	default: true,
	tag: "tag:yaml.org,2002:int",
	test: /^[-+]?[0-9][0-9_]*$/,
	resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
	stringify: stringifyNumber
};
var intHex = {
	identify: intIdentify,
	default: true,
	tag: "tag:yaml.org,2002:int",
	format: "HEX",
	test: /^[-+]?0x[0-9a-fA-F_]+$/,
	resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
	stringify: (node) => intStringify(node, 16, "0x")
};
var YAMLSet = class YAMLSet extends YAMLMap {
	constructor(schema) {
		super(schema);
		this.tag = YAMLSet.tag;
	}
	add(key) {
		let pair;
		if (isPair(key)) pair = key;
		else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null) pair = new Pair(key.key, null);
		else pair = new Pair(key, null);
		if (!findPair(this.items, pair.key)) this.items.push(pair);
	}
	/**
	* If `keepPair` is `true`, returns the Pair matching `key`.
	* Otherwise, returns the value of that Pair's key.
	*/
	get(key, keepPair) {
		const pair = findPair(this.items, key);
		return !keepPair && isPair(pair) ? isScalar(pair.key) ? pair.key.value : pair.key : pair;
	}
	set(key, value) {
		if (typeof value !== "boolean") throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
		const prev = findPair(this.items, key);
		if (prev && !value) this.items.splice(this.items.indexOf(prev), 1);
		else if (!prev && value) this.items.push(new Pair(key));
	}
	toJSON(_, ctx) {
		return super.toJSON(_, ctx, Set);
	}
	toString(ctx, onComment, onChompKeep) {
		if (!ctx) return JSON.stringify(this);
		if (this.hasAllNullValues(true)) return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
		else throw new Error("Set items must all have null values");
	}
	static from(schema, iterable, ctx) {
		const { replacer } = ctx;
		const set = new this(schema);
		if (iterable && Symbol.iterator in Object(iterable)) for (let value of iterable) {
			if (typeof replacer === "function") value = replacer.call(iterable, value, value);
			set.items.push(createPair(value, null, ctx));
		}
		return set;
	}
};
YAMLSet.tag = "tag:yaml.org,2002:set";
var set = {
	collection: "map",
	identify: (value) => value instanceof Set,
	nodeClass: YAMLSet,
	default: false,
	tag: "tag:yaml.org,2002:set",
	createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
	resolve(map, onError) {
		if (isMap(map)) {
			if (map.hasAllNullValues(true)) return Object.assign(new YAMLSet(), map);
			else onError("Set items must all have null values");
		} else onError("Expected a mapping for this tag");
		return map;
	}
};
/** Internal types handle bigint as number, because TS can't figure it out. */
function parseSexagesimal(str, asBigInt) {
	const sign = str[0];
	const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
	const num = (n) => asBigInt ? BigInt(n) : Number(n);
	const res = parts.replace(/_/g, "").split(":").reduce((res, p) => res * num(60) + num(p), num(0));
	return sign === "-" ? num(-1) * res : res;
}
/**
* hhhh:mm:ss.sss
*
* Internal types handle bigint as number, because TS can't figure it out.
*/
function stringifySexagesimal(node) {
	let { value } = node;
	let num = (n) => n;
	if (typeof value === "bigint") num = (n) => BigInt(n);
	else if (isNaN(value) || !isFinite(value)) return stringifyNumber(node);
	let sign = "";
	if (value < 0) {
		sign = "-";
		value *= num(-1);
	}
	const _60 = num(60);
	const parts = [value % _60];
	if (value < 60) parts.unshift(0);
	else {
		value = (value - parts[0]) / _60;
		parts.unshift(value % _60);
		if (value >= 60) {
			value = (value - parts[0]) / _60;
			parts.unshift(value);
		}
	}
	return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
}
var intTime = {
	identify: (value) => typeof value === "bigint" || Number.isInteger(value),
	default: true,
	tag: "tag:yaml.org,2002:int",
	format: "TIME",
	test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
	resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
	stringify: stringifySexagesimal
};
var floatTime = {
	identify: (value) => typeof value === "number",
	default: true,
	tag: "tag:yaml.org,2002:float",
	format: "TIME",
	test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
	resolve: (str) => parseSexagesimal(str, false),
	stringify: stringifySexagesimal
};
var timestamp = {
	identify: (value) => value instanceof Date,
	default: true,
	tag: "tag:yaml.org,2002:timestamp",
	test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
	resolve(str) {
		const match = str.match(timestamp.test);
		if (!match) throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
		const [, year, month, day, hour, minute, second] = match.map(Number);
		const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
		let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
		const tz = match[8];
		if (tz && tz !== "Z") {
			let d = parseSexagesimal(tz, false);
			if (Math.abs(d) < 30) d *= 60;
			date -= 6e4 * d;
		}
		return new Date(date);
	},
	stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
};
var schema = [
	map,
	seq,
	string,
	nullTag,
	trueTag,
	falseTag,
	intBin,
	intOct,
	int,
	intHex,
	floatNaN,
	floatExp,
	float,
	binary,
	merge,
	omap,
	pairs,
	set,
	intTime,
	floatTime,
	timestamp
];
var schemas = /* @__PURE__ */ new Map([
	["core", schema$2],
	["failsafe", [
		map,
		seq,
		string
	]],
	["json", schema$1],
	["yaml11", schema],
	["yaml-1.1", schema]
]);
var tagsByName = {
	binary,
	bool: boolTag,
	float: float$1,
	floatExp: floatExp$1,
	floatNaN: floatNaN$1,
	floatTime,
	int: int$1,
	intHex: intHex$1,
	intOct: intOct$1,
	intTime,
	map,
	merge,
	null: nullTag,
	omap,
	pairs,
	seq,
	set,
	timestamp
};
var coreKnownTags = {
	"tag:yaml.org,2002:binary": binary,
	"tag:yaml.org,2002:merge": merge,
	"tag:yaml.org,2002:omap": omap,
	"tag:yaml.org,2002:pairs": pairs,
	"tag:yaml.org,2002:set": set,
	"tag:yaml.org,2002:timestamp": timestamp
};
function getTags(customTags, schemaName, addMergeTag) {
	const schemaTags = schemas.get(schemaName);
	if (schemaTags && !customTags) return addMergeTag && !schemaTags.includes(merge) ? schemaTags.concat(merge) : schemaTags.slice();
	let tags = schemaTags;
	if (!tags) {
		if (Array.isArray(customTags)) tags = [];
		else {
			const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
			throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
		}
	}
	if (Array.isArray(customTags)) for (const tag of customTags) tags = tags.concat(tag);
	else if (typeof customTags === "function") tags = customTags(tags.slice());
	if (addMergeTag) tags = tags.concat(merge);
	return tags.reduce((tags, tag) => {
		const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
		if (!tagObj) {
			const tagName = JSON.stringify(tag);
			const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
			throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
		}
		if (!tags.includes(tagObj)) tags.push(tagObj);
		return tags;
	}, []);
}
var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
var Schema = class Schema {
	constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
		this.compat = Array.isArray(compat) ? getTags(compat, "compat") : compat ? getTags(null, compat) : null;
		this.name = typeof schema === "string" && schema || "core";
		this.knownTags = resolveKnownTags ? coreKnownTags : {};
		this.tags = getTags(customTags, this.name, merge);
		this.toStringOptions = toStringDefaults ?? null;
		Object.defineProperty(this, MAP, { value: map });
		Object.defineProperty(this, SCALAR$1, { value: string });
		Object.defineProperty(this, SEQ, { value: seq });
		this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
	}
	clone() {
		const copy = Object.create(Schema.prototype, Object.getOwnPropertyDescriptors(this));
		copy.tags = this.tags.slice();
		return copy;
	}
};
function stringifyDocument(doc, options) {
	const lines = [];
	let hasDirectives = options.directives === true;
	if (options.directives !== false && doc.directives) {
		const dir = doc.directives.toString(doc);
		if (dir) {
			lines.push(dir);
			hasDirectives = true;
		} else if (doc.directives.docStart) hasDirectives = true;
	}
	if (hasDirectives) lines.push("---");
	const ctx = createStringifyContext(doc, options);
	const { commentString } = ctx.options;
	if (doc.commentBefore) {
		if (lines.length !== 1) lines.unshift("");
		const cs = commentString(doc.commentBefore);
		lines.unshift(indentComment(cs, ""));
	}
	let chompKeep = false;
	let contentComment = null;
	if (doc.contents) {
		if (isNode(doc.contents)) {
			if (doc.contents.spaceBefore && hasDirectives) lines.push("");
			if (doc.contents.commentBefore) {
				const cs = commentString(doc.contents.commentBefore);
				lines.push(indentComment(cs, ""));
			}
			ctx.forceBlockIndent = !!doc.comment;
			contentComment = doc.contents.comment;
		}
		const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
		let body = stringify$1(doc.contents, ctx, () => contentComment = null, onChompKeep);
		if (contentComment) body += lineComment(body, "", commentString(contentComment));
		if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") lines[lines.length - 1] = `--- ${body}`;
		else lines.push(body);
	} else lines.push(stringify$1(doc.contents, ctx));
	if (doc.directives?.docEnd) {
		if (doc.comment) {
			const cs = commentString(doc.comment);
			if (cs.includes("\n")) {
				lines.push("...");
				lines.push(indentComment(cs, ""));
			} else lines.push(`... ${cs}`);
		} else lines.push("...");
	} else {
		let dc = doc.comment;
		if (dc && chompKeep) dc = dc.replace(/^\n+/, "");
		if (dc) {
			if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "") lines.push("");
			lines.push(indentComment(commentString(dc), ""));
		}
	}
	return lines.join("\n") + "\n";
}
var Document = class Document {
	constructor(value, replacer, options) {
		/** A comment before this Document */
		this.commentBefore = null;
		/** A comment immediately after this Document */
		this.comment = null;
		/** Errors encountered during parsing. */
		this.errors = [];
		/** Warnings encountered during parsing. */
		this.warnings = [];
		Object.defineProperty(this, NODE_TYPE, { value: DOC });
		let _replacer = null;
		if (typeof replacer === "function" || Array.isArray(replacer)) _replacer = replacer;
		else if (options === void 0 && replacer) {
			options = replacer;
			replacer = void 0;
		}
		const opt = Object.assign({
			intAsBigInt: false,
			keepSourceTokens: false,
			logLevel: "warn",
			prettyErrors: true,
			strict: true,
			stringKeys: false,
			uniqueKeys: true,
			version: "1.2"
		}, options);
		this.options = opt;
		let { version } = opt;
		if (options?._directives) {
			this.directives = options._directives.atDocument();
			if (this.directives.yaml.explicit) version = this.directives.yaml.version;
		} else this.directives = new Directives({ version });
		this.setSchema(version, options);
		this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
	}
	/**
	* Create a deep copy of this Document and its contents.
	*
	* Custom Node values that inherit from `Object` still refer to their original instances.
	*/
	clone() {
		const copy = Object.create(Document.prototype, { [NODE_TYPE]: { value: DOC } });
		copy.commentBefore = this.commentBefore;
		copy.comment = this.comment;
		copy.errors = this.errors.slice();
		copy.warnings = this.warnings.slice();
		copy.options = Object.assign({}, this.options);
		if (this.directives) copy.directives = this.directives.clone();
		copy.schema = this.schema.clone();
		copy.contents = isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
		if (this.range) copy.range = this.range.slice();
		return copy;
	}
	/** Adds a value to the document. */
	add(value) {
		if (assertCollection(this.contents)) this.contents.add(value);
	}
	/** Adds a value to the document. */
	addIn(path, value) {
		if (assertCollection(this.contents)) this.contents.addIn(path, value);
	}
	/**
	* Create a new `Alias` node, ensuring that the target `node` has the required anchor.
	*
	* If `node` already has an anchor, `name` is ignored.
	* Otherwise, the `node.anchor` value will be set to `name`,
	* or if an anchor with that name is already present in the document,
	* `name` will be used as a prefix for a new unique anchor.
	* If `name` is undefined, the generated anchor will use 'a' as a prefix.
	*/
	createAlias(node, name) {
		if (!node.anchor) {
			const prev = anchorNames(this);
			node.anchor = !name || prev.has(name) ? findNewAnchor(name || "a", prev) : name;
		}
		return new Alias(node.anchor);
	}
	createNode(value, replacer, options) {
		let _replacer = void 0;
		if (typeof replacer === "function") {
			value = replacer.call({ "": value }, "", value);
			_replacer = replacer;
		} else if (Array.isArray(replacer)) {
			const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
			const asStr = replacer.filter(keyToStr).map(String);
			if (asStr.length > 0) replacer = replacer.concat(asStr);
			_replacer = replacer;
		} else if (options === void 0 && replacer) {
			options = replacer;
			replacer = void 0;
		}
		const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
		const { onAnchor, setAnchors, sourceObjects } = createNodeAnchors(this, anchorPrefix || "a");
		const ctx = {
			aliasDuplicateObjects: aliasDuplicateObjects ?? true,
			keepUndefined: keepUndefined ?? false,
			onAnchor,
			onTagObj,
			replacer: _replacer,
			schema: this.schema,
			sourceObjects
		};
		const node = createNode(value, tag, ctx);
		if (flow && isCollection(node)) node.flow = true;
		setAnchors();
		return node;
	}
	/**
	* Convert a key and a value into a `Pair` using the current schema,
	* recursively wrapping all values as `Scalar` or `Collection` nodes.
	*/
	createPair(key, value, options = {}) {
		return new Pair(this.createNode(key, null, options), this.createNode(value, null, options));
	}
	/**
	* Removes a value from the document.
	* @returns `true` if the item was found and removed.
	*/
	delete(key) {
		return assertCollection(this.contents) ? this.contents.delete(key) : false;
	}
	/**
	* Removes a value from the document.
	* @returns `true` if the item was found and removed.
	*/
	deleteIn(path) {
		if (isEmptyPath(path)) {
			if (this.contents == null) return false;
			this.contents = null;
			return true;
		}
		return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
	}
	/**
	* Returns item at `key`, or `undefined` if not found. By default unwraps
	* scalar values from their surrounding node; to disable set `keepScalar` to
	* `true` (collections are always returned intact).
	*/
	get(key, keepScalar) {
		return isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
	}
	/**
	* Returns item at `path`, or `undefined` if not found. By default unwraps
	* scalar values from their surrounding node; to disable set `keepScalar` to
	* `true` (collections are always returned intact).
	*/
	getIn(path, keepScalar) {
		if (isEmptyPath(path)) return !keepScalar && isScalar(this.contents) ? this.contents.value : this.contents;
		return isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
	}
	/**
	* Checks if the document includes a value with the key `key`.
	*/
	has(key) {
		return isCollection(this.contents) ? this.contents.has(key) : false;
	}
	/**
	* Checks if the document includes a value at `path`.
	*/
	hasIn(path) {
		if (isEmptyPath(path)) return this.contents !== void 0;
		return isCollection(this.contents) ? this.contents.hasIn(path) : false;
	}
	/**
	* Sets a value in this document. For `!!set`, `value` needs to be a
	* boolean to add/remove the item from the set.
	*/
	set(key, value) {
		if (this.contents == null) this.contents = collectionFromPath(this.schema, [key], value);
		else if (assertCollection(this.contents)) this.contents.set(key, value);
	}
	/**
	* Sets a value in this document. For `!!set`, `value` needs to be a
	* boolean to add/remove the item from the set.
	*/
	setIn(path, value) {
		if (isEmptyPath(path)) this.contents = value;
		else if (this.contents == null) this.contents = collectionFromPath(this.schema, Array.from(path), value);
		else if (assertCollection(this.contents)) this.contents.setIn(path, value);
	}
	/**
	* Change the YAML version and schema used by the document.
	* A `null` version disables support for directives, explicit tags, anchors, and aliases.
	* It also requires the `schema` option to be given as a `Schema` instance value.
	*
	* Overrides all previously set schema options.
	*/
	setSchema(version, options = {}) {
		if (typeof version === "number") version = String(version);
		let opt;
		switch (version) {
			case "1.1":
				if (this.directives) this.directives.yaml.version = "1.1";
				else this.directives = new Directives({ version: "1.1" });
				opt = {
					resolveKnownTags: false,
					schema: "yaml-1.1"
				};
				break;
			case "1.2":
			case "next":
				if (this.directives) this.directives.yaml.version = version;
				else this.directives = new Directives({ version });
				opt = {
					resolveKnownTags: true,
					schema: "core"
				};
				break;
			case null:
				if (this.directives) delete this.directives;
				opt = null;
				break;
			default: {
				const sv = JSON.stringify(version);
				throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
			}
		}
		if (options.schema instanceof Object) this.schema = options.schema;
		else if (opt) this.schema = new Schema(Object.assign(opt, options));
		else throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
	}
	toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
		const ctx = {
			anchors: /* @__PURE__ */ new Map(),
			doc: this,
			keep: !json,
			mapAsMap: mapAsMap === true,
			mapKeyWarned: false,
			maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
		};
		const res = toJS(this.contents, jsonArg ?? "", ctx);
		if (typeof onAnchor === "function") for (const { count, res } of ctx.anchors.values()) onAnchor(res, count);
		return typeof reviver === "function" ? applyReviver(reviver, { "": res }, "", res) : res;
	}
	/**
	* A JSON representation of the document `contents`.
	*
	* @param jsonArg Used by `JSON.stringify` to indicate the array index or
	*   property name.
	*/
	toJSON(jsonArg, onAnchor) {
		return this.toJS({
			json: true,
			jsonArg,
			mapAsMap: false,
			onAnchor
		});
	}
	/** A YAML representation of the document. */
	toString(options = {}) {
		if (this.errors.length > 0) throw new Error("Document with errors cannot be stringified");
		if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
			const s = JSON.stringify(options.indent);
			throw new Error(`"indent" option must be a positive integer, not ${s}`);
		}
		return stringifyDocument(this, options);
	}
};
function assertCollection(contents) {
	if (isCollection(contents)) return true;
	throw new Error("Expected a YAML collection as document contents");
}
var YAMLError = class extends Error {
	constructor(name, pos, code, message) {
		super();
		this.name = name;
		this.code = code;
		this.message = message;
		this.pos = pos;
	}
};
var YAMLParseError = class extends YAMLError {
	constructor(pos, code, message) {
		super("YAMLParseError", pos, code, message);
	}
};
var YAMLWarning = class extends YAMLError {
	constructor(pos, code, message) {
		super("YAMLWarning", pos, code, message);
	}
};
var prettifyError = (src, lc) => (error) => {
	if (error.pos[0] === -1) return;
	error.linePos = error.pos.map((pos) => lc.linePos(pos));
	const { line, col } = error.linePos[0];
	error.message += ` at line ${line}, column ${col}`;
	let ci = col - 1;
	let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
	if (ci >= 60 && lineStr.length > 80) {
		const trimStart = Math.min(ci - 39, lineStr.length - 79);
		lineStr = "…" + lineStr.substring(trimStart);
		ci -= trimStart - 1;
	}
	if (lineStr.length > 80) lineStr = lineStr.substring(0, 79) + "…";
	if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
		let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
		if (prev.length > 80) prev = prev.substring(0, 79) + "…\n";
		lineStr = prev + lineStr;
	}
	if (/[^ ]/.test(lineStr)) {
		let count = 1;
		const end = error.linePos[1];
		if (end?.line === line && end.col > col) count = Math.max(1, Math.min(end.col - col, 80 - ci));
		const pointer = " ".repeat(ci) + "^".repeat(count);
		error.message += `:\n\n${lineStr}\n${pointer}\n`;
	}
};
function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
	let spaceBefore = false;
	let atNewline = startOnNewline;
	let hasSpace = startOnNewline;
	let comment = "";
	let commentSep = "";
	let hasNewline = false;
	let reqSpace = false;
	let tab = null;
	let anchor = null;
	let tag = null;
	let newlineAfterProp = null;
	let comma = null;
	let found = null;
	let start = null;
	for (const token of tokens) {
		if (reqSpace) {
			if (token.type !== "space" && token.type !== "newline" && token.type !== "comma") onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
			reqSpace = false;
		}
		if (tab) {
			if (atNewline && token.type !== "comment" && token.type !== "newline") onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
			tab = null;
		}
		switch (token.type) {
			case "space":
				if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) tab = token;
				hasSpace = true;
				break;
			case "comment": {
				if (!hasSpace) onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
				const cb = token.source.substring(1) || " ";
				if (!comment) comment = cb;
				else comment += commentSep + cb;
				commentSep = "";
				atNewline = false;
				break;
			}
			case "newline":
				if (atNewline) {
					if (comment) comment += token.source;
					else if (!found || indicator !== "seq-item-ind") spaceBefore = true;
				} else commentSep += token.source;
				atNewline = true;
				hasNewline = true;
				if (anchor || tag) newlineAfterProp = token;
				hasSpace = true;
				break;
			case "anchor":
				if (anchor) onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
				if (token.source.endsWith(":")) onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
				anchor = token;
				start ?? (start = token.offset);
				atNewline = false;
				hasSpace = false;
				reqSpace = true;
				break;
			case "tag":
				if (tag) onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
				tag = token;
				start ?? (start = token.offset);
				atNewline = false;
				hasSpace = false;
				reqSpace = true;
				break;
			case indicator:
				if (anchor || tag) onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
				if (found) onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
				found = token;
				atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
				hasSpace = false;
				break;
			case "comma": if (flow) {
				if (comma) onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
				comma = token;
				atNewline = false;
				hasSpace = false;
				break;
			}
			default:
				onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
				atNewline = false;
				hasSpace = false;
		}
	}
	const last = tokens[tokens.length - 1];
	const end = last ? last.offset + last.source.length : offset;
	if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
	if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq")) onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
	return {
		comma,
		found,
		spaceBefore,
		comment,
		hasNewline,
		anchor,
		tag,
		newlineAfterProp,
		end,
		start: start ?? end
	};
}
function containsNewline(key) {
	if (!key) return null;
	switch (key.type) {
		case "alias":
		case "scalar":
		case "double-quoted-scalar":
		case "single-quoted-scalar":
			if (key.source.includes("\n")) return true;
			if (key.end) {
				for (const st of key.end) if (st.type === "newline") return true;
			}
			return false;
		case "flow-collection":
			for (const it of key.items) {
				for (const st of it.start) if (st.type === "newline") return true;
				if (it.sep) {
					for (const st of it.sep) if (st.type === "newline") return true;
				}
				if (containsNewline(it.key) || containsNewline(it.value)) return true;
			}
			return false;
		default: return true;
	}
}
function flowIndentCheck(indent, fc, onError) {
	if (fc?.type === "flow-collection") {
		const end = fc.end[0];
		if (end.indent === indent && (end.source === "]" || end.source === "}") && containsNewline(fc)) onError(end, "BAD_INDENT", "Flow end indicator should be more indented than parent", true);
	}
}
function mapIncludes(ctx, items, search) {
	const { uniqueKeys } = ctx.options;
	if (uniqueKeys === false) return false;
	const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || isScalar(a) && isScalar(b) && a.value === b.value;
	return items.some((pair) => isEqual(pair.key, search));
}
var startColMsg = "All mapping items must start at the same column";
function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
	const map = new ((tag?.nodeClass) ?? YAMLMap)(ctx.schema);
	if (ctx.atRoot) ctx.atRoot = false;
	let offset = bm.offset;
	let commentEnd = null;
	for (const collItem of bm.items) {
		const { start, key, sep, value } = collItem;
		const keyProps = resolveProps(start, {
			indicator: "explicit-key-ind",
			next: key ?? sep?.[0],
			offset,
			onError,
			parentIndent: bm.indent,
			startOnNewline: true
		});
		const implicitKey = !keyProps.found;
		if (implicitKey) {
			if (key) {
				if (key.type === "block-seq") onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
				else if ("indent" in key && key.indent !== bm.indent) onError(offset, "BAD_INDENT", startColMsg);
			}
			if (!keyProps.anchor && !keyProps.tag && !sep) {
				commentEnd = keyProps.end;
				if (keyProps.comment) {
					if (map.comment) map.comment += "\n" + keyProps.comment;
					else map.comment = keyProps.comment;
				}
				continue;
			}
			if (keyProps.newlineAfterProp || containsNewline(key)) onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
		} else if (keyProps.found?.indent !== bm.indent) onError(offset, "BAD_INDENT", startColMsg);
		ctx.atKey = true;
		const keyStart = keyProps.end;
		const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
		if (ctx.schema.compat) flowIndentCheck(bm.indent, key, onError);
		ctx.atKey = false;
		if (mapIncludes(ctx, map.items, keyNode)) onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
		const valueProps = resolveProps(sep ?? [], {
			indicator: "map-value-ind",
			next: value,
			offset: keyNode.range[2],
			onError,
			parentIndent: bm.indent,
			startOnNewline: !key || key.type === "block-scalar"
		});
		offset = valueProps.end;
		if (valueProps.found) {
			if (implicitKey) {
				if (value?.type === "block-map" && !valueProps.hasNewline) onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
				if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024) onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
			}
			const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep, null, valueProps, onError);
			if (ctx.schema.compat) flowIndentCheck(bm.indent, value, onError);
			offset = valueNode.range[2];
			const pair = new Pair(keyNode, valueNode);
			if (ctx.options.keepSourceTokens) pair.srcToken = collItem;
			map.items.push(pair);
		} else {
			if (implicitKey) onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
			if (valueProps.comment) {
				if (keyNode.comment) keyNode.comment += "\n" + valueProps.comment;
				else keyNode.comment = valueProps.comment;
			}
			const pair = new Pair(keyNode);
			if (ctx.options.keepSourceTokens) pair.srcToken = collItem;
			map.items.push(pair);
		}
	}
	if (commentEnd && commentEnd < offset) onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
	map.range = [
		bm.offset,
		offset,
		commentEnd ?? offset
	];
	return map;
}
function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
	const seq = new ((tag?.nodeClass) ?? YAMLSeq)(ctx.schema);
	if (ctx.atRoot) ctx.atRoot = false;
	if (ctx.atKey) ctx.atKey = false;
	let offset = bs.offset;
	let commentEnd = null;
	for (const { start, value } of bs.items) {
		const props = resolveProps(start, {
			indicator: "seq-item-ind",
			next: value,
			offset,
			onError,
			parentIndent: bs.indent,
			startOnNewline: true
		});
		if (!props.found) {
			if (props.anchor || props.tag || value) {
				if (value?.type === "block-seq") onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
				else onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
			} else {
				commentEnd = props.end;
				if (props.comment) seq.comment = props.comment;
				continue;
			}
		}
		const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
		if (ctx.schema.compat) flowIndentCheck(bs.indent, value, onError);
		offset = node.range[2];
		seq.items.push(node);
	}
	seq.range = [
		bs.offset,
		offset,
		commentEnd ?? offset
	];
	return seq;
}
function resolveEnd(end, offset, reqSpace, onError) {
	let comment = "";
	if (end) {
		let hasSpace = false;
		let sep = "";
		for (const token of end) {
			const { source, type } = token;
			switch (type) {
				case "space":
					hasSpace = true;
					break;
				case "comment": {
					if (reqSpace && !hasSpace) onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
					const cb = source.substring(1) || " ";
					if (!comment) comment = cb;
					else comment += sep + cb;
					sep = "";
					break;
				}
				case "newline":
					if (comment) sep += source;
					hasSpace = true;
					break;
				default: onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
			}
			offset += source.length;
		}
	}
	return {
		comment,
		offset
	};
}
var blockMsg = "Block collections are not allowed within flow collections";
var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
	const isMap = fc.start.source === "{";
	const fcName = isMap ? "flow map" : "flow sequence";
	const coll = new ((tag?.nodeClass) ?? (isMap ? YAMLMap : YAMLSeq))(ctx.schema);
	coll.flow = true;
	const atRoot = ctx.atRoot;
	if (atRoot) ctx.atRoot = false;
	if (ctx.atKey) ctx.atKey = false;
	let offset = fc.offset + fc.start.source.length;
	for (let i = 0; i < fc.items.length; ++i) {
		const collItem = fc.items[i];
		const { start, key, sep, value } = collItem;
		const props = resolveProps(start, {
			flow: fcName,
			indicator: "explicit-key-ind",
			next: key ?? sep?.[0],
			offset,
			onError,
			parentIndent: fc.indent,
			startOnNewline: false
		});
		if (!props.found) {
			if (!props.anchor && !props.tag && !sep && !value) {
				if (i === 0 && props.comma) onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
				else if (i < fc.items.length - 1) onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
				if (props.comment) {
					if (coll.comment) coll.comment += "\n" + props.comment;
					else coll.comment = props.comment;
				}
				offset = props.end;
				continue;
			}
			if (!isMap && ctx.options.strict && containsNewline(key)) onError(key, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
		}
		if (i === 0) {
			if (props.comma) onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
		} else {
			if (!props.comma) onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
			if (props.comment) {
				let prevItemComment = "";
				loop: for (const st of start) switch (st.type) {
					case "comma":
					case "space": break;
					case "comment":
						prevItemComment = st.source.substring(1);
						break loop;
					default: break loop;
				}
				if (prevItemComment) {
					let prev = coll.items[coll.items.length - 1];
					if (isPair(prev)) prev = prev.value ?? prev.key;
					if (prev.comment) prev.comment += "\n" + prevItemComment;
					else prev.comment = prevItemComment;
					props.comment = props.comment.substring(prevItemComment.length + 1);
				}
			}
		}
		if (!isMap && !sep && !props.found) {
			const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep, null, props, onError);
			coll.items.push(valueNode);
			offset = valueNode.range[2];
			if (isBlock(value)) onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
		} else {
			ctx.atKey = true;
			const keyStart = props.end;
			const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
			if (isBlock(key)) onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
			ctx.atKey = false;
			const valueProps = resolveProps(sep ?? [], {
				flow: fcName,
				indicator: "map-value-ind",
				next: value,
				offset: keyNode.range[2],
				onError,
				parentIndent: fc.indent,
				startOnNewline: false
			});
			if (valueProps.found) {
				if (!isMap && !props.found && ctx.options.strict) {
					if (sep) for (const st of sep) {
						if (st === valueProps.found) break;
						if (st.type === "newline") {
							onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
							break;
						}
					}
					if (props.start < valueProps.found.offset - 1024) onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
				}
			} else if (value) {
				if ("source" in value && value.source?.[0] === ":") onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
				else onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
			}
			const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep, null, valueProps, onError) : null;
			if (valueNode) {
				if (isBlock(value)) onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
			} else if (valueProps.comment) {
				if (keyNode.comment) keyNode.comment += "\n" + valueProps.comment;
				else keyNode.comment = valueProps.comment;
			}
			const pair = new Pair(keyNode, valueNode);
			if (ctx.options.keepSourceTokens) pair.srcToken = collItem;
			if (isMap) {
				const map = coll;
				if (mapIncludes(ctx, map.items, keyNode)) onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
				map.items.push(pair);
			} else {
				const map = new YAMLMap(ctx.schema);
				map.flow = true;
				map.items.push(pair);
				const endRange = (valueNode ?? keyNode).range;
				map.range = [
					keyNode.range[0],
					endRange[1],
					endRange[2]
				];
				coll.items.push(map);
			}
			offset = valueNode ? valueNode.range[2] : valueProps.end;
		}
	}
	const expectedEnd = isMap ? "}" : "]";
	const [ce, ...ee] = fc.end;
	let cePos = offset;
	if (ce?.source === expectedEnd) cePos = ce.offset + ce.source.length;
	else {
		const name = fcName[0].toUpperCase() + fcName.substring(1);
		const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
		onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
		if (ce && ce.source.length !== 1) ee.unshift(ce);
	}
	if (ee.length > 0) {
		const end = resolveEnd(ee, cePos, ctx.options.strict, onError);
		if (end.comment) {
			if (coll.comment) coll.comment += "\n" + end.comment;
			else coll.comment = end.comment;
		}
		coll.range = [
			fc.offset,
			cePos,
			end.offset
		];
	} else coll.range = [
		fc.offset,
		cePos,
		cePos
	];
	return coll;
}
function resolveCollection(CN, ctx, token, onError, tagName, tag) {
	const coll = token.type === "block-map" ? resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection(CN, ctx, token, onError, tag);
	const Coll = coll.constructor;
	if (tagName === "!" || tagName === Coll.tagName) {
		coll.tag = Coll.tagName;
		return coll;
	}
	if (tagName) coll.tag = tagName;
	return coll;
}
function composeCollection(CN, ctx, token, props, onError) {
	const tagToken = props.tag;
	const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
	if (token.type === "block-seq") {
		const { anchor, newlineAfterProp: nl } = props;
		const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
		if (lastProp && (!nl || nl.offset < lastProp.offset)) onError(lastProp, "MISSING_CHAR", "Missing newline after block sequence props");
	}
	const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
	if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.tagName && expType === "seq") return resolveCollection(CN, ctx, token, onError, tagName);
	let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
	if (!tag) {
		const kt = ctx.schema.knownTags[tagName];
		if (kt?.collection === expType) {
			ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
			tag = kt;
		} else {
			if (kt) onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
			else onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
			return resolveCollection(CN, ctx, token, onError, tagName);
		}
	}
	const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
	const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
	const node = isNode(res) ? res : new Scalar(res);
	node.range = coll.range;
	node.tag = tagName;
	if (tag?.format) node.format = tag.format;
	return node;
}
function resolveBlockScalar(ctx, scalar, onError) {
	const start = scalar.offset;
	const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
	if (!header) return {
		value: "",
		type: null,
		comment: "",
		range: [
			start,
			start,
			start
		]
	};
	const type = header.mode === ">" ? Scalar.BLOCK_FOLDED : Scalar.BLOCK_LITERAL;
	const lines = scalar.source ? splitLines(scalar.source) : [];
	let chompStart = lines.length;
	for (let i = lines.length - 1; i >= 0; --i) {
		const content = lines[i][1];
		if (content === "" || content === "\r") chompStart = i;
		else break;
	}
	if (chompStart === 0) {
		const value = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
		let end = start + header.length;
		if (scalar.source) end += scalar.source.length;
		return {
			value,
			type,
			comment: header.comment,
			range: [
				start,
				end,
				end
			]
		};
	}
	let trimIndent = scalar.indent + header.indent;
	let offset = scalar.offset + header.length;
	let contentStart = 0;
	for (let i = 0; i < chompStart; ++i) {
		const [indent, content] = lines[i];
		if (content === "" || content === "\r") {
			if (header.indent === 0 && indent.length > trimIndent) trimIndent = indent.length;
		} else {
			if (indent.length < trimIndent) onError(offset + indent.length, "MISSING_CHAR", "Block scalars with more-indented leading empty lines must use an explicit indentation indicator");
			if (header.indent === 0) trimIndent = indent.length;
			contentStart = i;
			if (trimIndent === 0 && !ctx.atRoot) onError(offset, "BAD_INDENT", "Block scalar values in collections must be indented");
			break;
		}
		offset += indent.length + content.length + 1;
	}
	for (let i = lines.length - 1; i >= chompStart; --i) if (lines[i][0].length > trimIndent) chompStart = i + 1;
	let value = "";
	let sep = "";
	let prevMoreIndented = false;
	for (let i = 0; i < contentStart; ++i) value += lines[i][0].slice(trimIndent) + "\n";
	for (let i = contentStart; i < chompStart; ++i) {
		let [indent, content] = lines[i];
		offset += indent.length + content.length + 1;
		const crlf = content[content.length - 1] === "\r";
		if (crlf) content = content.slice(0, -1);
		/* istanbul ignore if already caught in lexer */
		if (content && indent.length < trimIndent) {
			const message = `Block scalar lines must not be less indented than their ${header.indent ? "explicit indentation indicator" : "first line"}`;
			onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
			indent = "";
		}
		if (type === Scalar.BLOCK_LITERAL) {
			value += sep + indent.slice(trimIndent) + content;
			sep = "\n";
		} else if (indent.length > trimIndent || content[0] === "	") {
			if (sep === " ") sep = "\n";
			else if (!prevMoreIndented && sep === "\n") sep = "\n\n";
			value += sep + indent.slice(trimIndent) + content;
			sep = "\n";
			prevMoreIndented = true;
		} else if (content === "") {
			if (sep === "\n") value += "\n";
			else sep = "\n";
		} else {
			value += sep + content;
			sep = " ";
			prevMoreIndented = false;
		}
	}
	switch (header.chomp) {
		case "-": break;
		case "+":
			for (let i = chompStart; i < lines.length; ++i) value += "\n" + lines[i][0].slice(trimIndent);
			if (value[value.length - 1] !== "\n") value += "\n";
			break;
		default: value += "\n";
	}
	const end = start + header.length + scalar.source.length;
	return {
		value,
		type,
		comment: header.comment,
		range: [
			start,
			end,
			end
		]
	};
}
function parseBlockScalarHeader({ offset, props }, strict, onError) {
	/* istanbul ignore if should not happen */
	if (props[0].type !== "block-scalar-header") {
		onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
		return null;
	}
	const { source } = props[0];
	const mode = source[0];
	let indent = 0;
	let chomp = "";
	let error = -1;
	for (let i = 1; i < source.length; ++i) {
		const ch = source[i];
		if (!chomp && (ch === "-" || ch === "+")) chomp = ch;
		else {
			const n = Number(ch);
			if (!indent && n) indent = n;
			else if (error === -1) error = offset + i;
		}
	}
	if (error !== -1) onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
	let hasSpace = false;
	let comment = "";
	let length = source.length;
	for (let i = 1; i < props.length; ++i) {
		const token = props[i];
		switch (token.type) {
			case "space": hasSpace = true;
			case "newline":
				length += token.source.length;
				break;
			case "comment":
				if (strict && !hasSpace) onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
				length += token.source.length;
				comment = token.source.substring(1);
				break;
			case "error":
				onError(token, "UNEXPECTED_TOKEN", token.message);
				length += token.source.length;
				break;
			/* istanbul ignore next should not happen */
			default: {
				onError(token, "UNEXPECTED_TOKEN", `Unexpected token in block scalar header: ${token.type}`);
				const ts = token.source;
				if (ts && typeof ts === "string") length += ts.length;
			}
		}
	}
	return {
		mode,
		indent,
		chomp,
		comment,
		length
	};
}
/** @returns Array of lines split up as `[indent, content]` */
function splitLines(source) {
	const split = source.split(/\n( *)/);
	const first = split[0];
	const m = first.match(/^( *)/);
	const lines = [m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first]];
	for (let i = 1; i < split.length; i += 2) lines.push([split[i], split[i + 1]]);
	return lines;
}
function resolveFlowScalar(scalar, strict, onError) {
	const { offset, type, source, end } = scalar;
	let _type;
	let value;
	const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
	switch (type) {
		case "scalar":
			_type = Scalar.PLAIN;
			value = plainValue(source, _onError);
			break;
		case "single-quoted-scalar":
			_type = Scalar.QUOTE_SINGLE;
			value = singleQuotedValue(source, _onError);
			break;
		case "double-quoted-scalar":
			_type = Scalar.QUOTE_DOUBLE;
			value = doubleQuotedValue(source, _onError);
			break;
		/* istanbul ignore next should not happen */
		default:
			onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
			return {
				value: "",
				type: null,
				comment: "",
				range: [
					offset,
					offset + source.length,
					offset + source.length
				]
			};
	}
	const valueEnd = offset + source.length;
	const re = resolveEnd(end, valueEnd, strict, onError);
	return {
		value,
		type: _type,
		comment: re.comment,
		range: [
			offset,
			valueEnd,
			re.offset
		]
	};
}
function plainValue(source, onError) {
	let badChar = "";
	switch (source[0]) {
		/* istanbul ignore next should not happen */
		case "	":
			badChar = "a tab character";
			break;
		case ",":
			badChar = "flow indicator character ,";
			break;
		case "%":
			badChar = "directive indicator character %";
			break;
		case "|":
		case ">":
			badChar = `block scalar indicator ${source[0]}`;
			break;
		case "@":
		case "`": badChar = `reserved character ${source[0]}`;
	}
	if (badChar) onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
	return unfoldLines(source);
}
function singleQuotedValue(source, onError) {
	if (source[source.length - 1] !== "'" || source.length === 1) onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
	return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
}
function unfoldLines(source) {
	const line = /(.*?)\r?\n/sy;
	let match = line.exec(source);
	if (!match) return source;
	/**
	* The negative lookbehinds in these RegExps are to
	* prevent causing a polynomial search time in certain cases.
	*
	* The try-catch is for Safari < 16.4 and other old browsers:
	* https://caniuse.com/js-regexp-lookbehind
	*/
	let trimEnd, trimBoth;
	try {
		trimEnd = /* @__PURE__ */ new RegExp("(?<![ 	])[ 	]+$");
		trimBoth = /* @__PURE__ */ new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
	} catch {
		trimEnd = /[ \t]+$/;
		trimBoth = /^[ \t]+|[ \t]+$/g;
	}
	let res = match[1].replace(trimEnd, "");
	let sep = " ";
	let pos = line.lastIndex;
	while (match = line.exec(source)) {
		const lm = match[1].replace(trimBoth, "");
		if (lm === "") {
			if (sep === "\n") res += sep;
			else sep = "\n";
		} else {
			res += sep + lm;
			sep = " ";
		}
		pos = line.lastIndex;
	}
	const last = /[ \t]*(.*)/sy;
	last.lastIndex = pos;
	match = last.exec(source);
	return res + sep + (match?.[1] ?? "");
}
function doubleQuotedValue(source, onError) {
	let res = "";
	for (let i = 1; i < source.length - 1; ++i) {
		const ch = source[i];
		if (ch === "\r" && source[i + 1] === "\n") continue;
		if (ch === "\n") {
			const { fold, offset } = foldNewline(source, i);
			res += fold;
			i = offset;
		} else if (ch === "\\") {
			let next = source[++i];
			const cc = escapeCodes[next];
			if (cc) res += cc;
			else if (next === "\n") {
				next = source[i + 1];
				while (next === " " || next === "	") next = source[++i + 1];
			} else if (next === "\r" && source[i + 1] === "\n") {
				next = source[++i + 1];
				while (next === " " || next === "	") next = source[++i + 1];
			} else if (next === "x" || next === "u" || next === "U") {
				const length = next === "x" ? 2 : next === "u" ? 4 : 8;
				res += parseCharCode(source, i + 1, length, onError);
				i += length;
			} else {
				const raw = source.substr(i - 1, 2);
				onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
				res += raw;
			}
		} else if (ch === " " || ch === "	") {
			const wsStart = i;
			let next = source[i + 1];
			while (next === " " || next === "	") next = source[++i + 1];
			if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n")) res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
		} else res += ch;
	}
	if (source[source.length - 1] !== "\"" || source.length === 1) onError(source.length, "MISSING_CHAR", "Missing closing \"quote");
	return res;
}
/**
* Fold a single newline into a space, multiple newlines to N - 1 newlines.
* Presumes `source[offset] === '\n'`
*/
function foldNewline(source, offset) {
	let fold = "";
	let ch = source[offset + 1];
	while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
		if (ch === "\r" && source[offset + 2] !== "\n") break;
		if (ch === "\n") fold += "\n";
		offset += 1;
		ch = source[offset + 1];
	}
	if (!fold) fold = " ";
	return {
		fold,
		offset
	};
}
var escapeCodes = {
	"0": "\0",
	a: "\x07",
	b: "\b",
	e: "\x1B",
	f: "\f",
	n: "\n",
	r: "\r",
	t: "	",
	v: "\v",
	N: "",
	_: "\xA0",
	L: "\u2028",
	P: "\u2029",
	" ": " ",
	"\"": "\"",
	"/": "/",
	"\\": "\\",
	"	": "	"
};
function parseCharCode(source, offset, length, onError) {
	const cc = source.substr(offset, length);
	const code = cc.length === length && /^[0-9a-fA-F]+$/.test(cc) ? parseInt(cc, 16) : NaN;
	try {
		return String.fromCodePoint(code);
	} catch {
		const raw = source.substr(offset - 2, length + 2);
		onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
		return raw;
	}
}
function composeScalar(ctx, token, tagToken, onError) {
	const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar(ctx, token, onError) : resolveFlowScalar(token, ctx.options.strict, onError);
	const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
	let tag;
	if (ctx.options.stringKeys && ctx.atKey) tag = ctx.schema[SCALAR$1];
	else if (tagName) tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
	else if (token.type === "scalar") tag = findScalarTagByTest(ctx, value, token, onError);
	else tag = ctx.schema[SCALAR$1];
	let scalar;
	try {
		const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
		scalar = isScalar(res) ? res : new Scalar(res);
	} catch (error) {
		const msg = error instanceof Error ? error.message : String(error);
		onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
		scalar = new Scalar(value);
	}
	scalar.range = range;
	scalar.source = value;
	if (type) scalar.type = type;
	if (tagName) scalar.tag = tagName;
	if (tag.format) scalar.format = tag.format;
	if (comment) scalar.comment = comment;
	return scalar;
}
function findScalarTagByName(schema, value, tagName, tagToken, onError) {
	if (tagName === "!") return schema[SCALAR$1];
	const matchWithTest = [];
	for (const tag of schema.tags) if (!tag.collection && tag.tag === tagName) {
		if (tag.default && tag.test) matchWithTest.push(tag);
		else return tag;
	}
	for (const tag of matchWithTest) if (tag.test?.test(value)) return tag;
	const kt = schema.knownTags[tagName];
	if (kt && !kt.collection) {
		schema.tags.push(Object.assign({}, kt, {
			default: false,
			test: void 0
		}));
		return kt;
	}
	onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
	return schema[SCALAR$1];
}
function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
	const tag = schema.tags.find((tag) => (tag.default === true || atKey && tag.default === "key") && tag.test?.test(value)) || schema[SCALAR$1];
	if (schema.compat) {
		const compat = schema.compat.find((tag) => tag.default && tag.test?.test(value)) ?? schema[SCALAR$1];
		if (tag.tag !== compat.tag) onError(token, "TAG_RESOLVE_FAILED", `Value may be parsed as either ${directives.tagString(tag.tag)} or ${directives.tagString(compat.tag)}`, true);
	}
	return tag;
}
function emptyScalarPosition(offset, before, pos) {
	if (before) {
		pos ?? (pos = before.length);
		for (let i = pos - 1; i >= 0; --i) {
			let st = before[i];
			switch (st.type) {
				case "space":
				case "comment":
				case "newline":
					offset -= st.source.length;
					continue;
			}
			st = before[++i];
			while (st?.type === "space") {
				offset += st.source.length;
				st = before[++i];
			}
			break;
		}
	}
	return offset;
}
var CN = {
	composeNode,
	composeEmptyNode
};
function composeNode(ctx, token, props, onError) {
	const atKey = ctx.atKey;
	const { spaceBefore, comment, anchor, tag } = props;
	let node;
	let isSrcToken = true;
	switch (token.type) {
		case "alias":
			node = composeAlias(ctx, token, onError);
			if (anchor || tag) onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
			break;
		case "scalar":
		case "single-quoted-scalar":
		case "double-quoted-scalar":
		case "block-scalar":
			node = composeScalar(ctx, token, tag, onError);
			if (anchor) node.anchor = anchor.source.substring(1);
			break;
		case "block-map":
		case "block-seq":
		case "flow-collection":
			try {
				node = composeCollection(CN, ctx, token, props, onError);
				if (anchor) node.anchor = anchor.source.substring(1);
			} catch (error) {
				onError(token, "RESOURCE_EXHAUSTION", error instanceof Error ? error.message : String(error));
			}
			break;
		default:
			onError(token, "UNEXPECTED_TOKEN", token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`);
			isSrcToken = false;
	}
	node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
	if (anchor && node.anchor === "") onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
	if (atKey && ctx.options.stringKeys && (!isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) onError(tag ?? token, "NON_STRING_KEY", "With stringKeys, all keys must be strings");
	if (spaceBefore) node.spaceBefore = true;
	if (comment) {
		if (token.type === "scalar" && token.source === "") node.comment = comment;
		else node.commentBefore = comment;
	}
	if (ctx.options.keepSourceTokens && isSrcToken) node.srcToken = token;
	return node;
}
function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
	const node = composeScalar(ctx, {
		type: "scalar",
		offset: emptyScalarPosition(offset, before, pos),
		indent: -1,
		source: ""
	}, tag, onError);
	if (anchor) {
		node.anchor = anchor.source.substring(1);
		if (node.anchor === "") onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
	}
	if (spaceBefore) node.spaceBefore = true;
	if (comment) {
		node.comment = comment;
		node.range[2] = end;
	}
	return node;
}
function composeAlias({ options }, { offset, source, end }, onError) {
	const alias = new Alias(source.substring(1));
	if (alias.source === "") onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
	if (alias.source.endsWith(":")) onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
	const valueEnd = offset + source.length;
	const re = resolveEnd(end, valueEnd, options.strict, onError);
	alias.range = [
		offset,
		valueEnd,
		re.offset
	];
	if (re.comment) alias.comment = re.comment;
	return alias;
}
function composeDoc(options, directives, { offset, start, value, end }, onError) {
	const doc = new Document(void 0, Object.assign({ _directives: directives }, options));
	const ctx = {
		atKey: false,
		atRoot: true,
		directives: doc.directives,
		options: doc.options,
		schema: doc.schema
	};
	const props = resolveProps(start, {
		indicator: "doc-start",
		next: value ?? end?.[0],
		offset,
		onError,
		parentIndent: 0,
		startOnNewline: true
	});
	if (props.found) {
		doc.directives.docStart = true;
		if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline) onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
	}
	doc.contents = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
	const contentEnd = doc.contents.range[2];
	const re = resolveEnd(end, contentEnd, false, onError);
	if (re.comment) doc.comment = re.comment;
	doc.range = [
		offset,
		contentEnd,
		re.offset
	];
	return doc;
}
function getErrorPos(src) {
	if (typeof src === "number") return [src, src + 1];
	if (Array.isArray(src)) return src.length === 2 ? src : [src[0], src[1]];
	const { offset, source } = src;
	return [offset, offset + (typeof source === "string" ? source.length : 1)];
}
function parsePrelude(prelude) {
	let comment = "";
	let atComment = false;
	let afterEmptyLine = false;
	for (let i = 0; i < prelude.length; ++i) {
		const source = prelude[i];
		switch (source[0]) {
			case "#":
				comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
				atComment = true;
				afterEmptyLine = false;
				break;
			case "%":
				if (prelude[i + 1]?.[0] !== "#") i += 1;
				atComment = false;
				break;
			default:
				if (!atComment) afterEmptyLine = true;
				atComment = false;
		}
	}
	return {
		comment,
		afterEmptyLine
	};
}
/**
* Compose a stream of CST nodes into a stream of YAML Documents.
*
* ```ts
* import { Composer, Parser } from 'yaml'
*
* const src: string = ...
* const tokens = new Parser().parse(src)
* const docs = new Composer().compose(tokens)
* ```
*/
var Composer = class {
	constructor(options = {}) {
		this.doc = null;
		this.atDirectives = false;
		this.prelude = [];
		this.errors = [];
		this.warnings = [];
		this.onError = (source, code, message, warning) => {
			const pos = getErrorPos(source);
			if (warning) this.warnings.push(new YAMLWarning(pos, code, message));
			else this.errors.push(new YAMLParseError(pos, code, message));
		};
		this.directives = new Directives({ version: options.version || "1.2" });
		this.options = options;
	}
	decorate(doc, afterDoc) {
		const { comment, afterEmptyLine } = parsePrelude(this.prelude);
		if (comment) {
			const dc = doc.contents;
			if (afterDoc) doc.comment = doc.comment ? `${doc.comment}\n${comment}` : comment;
			else if (afterEmptyLine || doc.directives.docStart || !dc) doc.commentBefore = comment;
			else if (isCollection(dc) && !dc.flow && dc.items.length > 0) {
				let it = dc.items[0];
				if (isPair(it)) it = it.key;
				const cb = it.commentBefore;
				it.commentBefore = cb ? `${comment}\n${cb}` : comment;
			} else {
				const cb = dc.commentBefore;
				dc.commentBefore = cb ? `${comment}\n${cb}` : comment;
			}
		}
		if (afterDoc) {
			for (let i = 0; i < this.errors.length; ++i) doc.errors.push(this.errors[i]);
			for (let i = 0; i < this.warnings.length; ++i) doc.warnings.push(this.warnings[i]);
		} else {
			doc.errors = this.errors;
			doc.warnings = this.warnings;
		}
		this.prelude = [];
		this.errors = [];
		this.warnings = [];
	}
	/**
	* Current stream status information.
	*
	* Mostly useful at the end of input for an empty stream.
	*/
	streamInfo() {
		return {
			comment: parsePrelude(this.prelude).comment,
			directives: this.directives,
			errors: this.errors,
			warnings: this.warnings
		};
	}
	/**
	* Compose tokens into documents.
	*
	* @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
	* @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
	*/
	*compose(tokens, forceDoc = false, endOffset = -1) {
		for (const token of tokens) yield* this.next(token);
		yield* this.end(forceDoc, endOffset);
	}
	/** Advance the composer by one CST token. */
	*next(token) {
		switch (token.type) {
			case "directive":
				this.directives.add(token.source, (offset, message, warning) => {
					const pos = getErrorPos(token);
					pos[0] += offset;
					this.onError(pos, "BAD_DIRECTIVE", message, warning);
				});
				this.prelude.push(token.source);
				this.atDirectives = true;
				break;
			case "document": {
				const doc = composeDoc(this.options, this.directives, token, this.onError);
				if (this.atDirectives && !doc.directives.docStart) this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
				this.decorate(doc, false);
				if (this.doc) yield this.doc;
				this.doc = doc;
				this.atDirectives = false;
				break;
			}
			case "byte-order-mark":
			case "space": break;
			case "comment":
			case "newline":
				this.prelude.push(token.source);
				break;
			case "error": {
				const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
				const error = new YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
				if (this.atDirectives || !this.doc) this.errors.push(error);
				else this.doc.errors.push(error);
				break;
			}
			case "doc-end": {
				if (!this.doc) {
					this.errors.push(new YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", "Unexpected doc-end without preceding document"));
					break;
				}
				this.doc.directives.docEnd = true;
				const end = resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
				this.decorate(this.doc, true);
				if (end.comment) {
					const dc = this.doc.comment;
					this.doc.comment = dc ? `${dc}\n${end.comment}` : end.comment;
				}
				this.doc.range[2] = end.offset;
				break;
			}
			default: this.errors.push(new YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
		}
	}
	/**
	* Call at end of input to yield any remaining document.
	*
	* @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
	* @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
	*/
	*end(forceDoc = false, endOffset = -1) {
		if (this.doc) {
			this.decorate(this.doc, true);
			yield this.doc;
			this.doc = null;
		} else if (forceDoc) {
			const doc = new Document(void 0, Object.assign({ _directives: this.directives }, this.options));
			if (this.atDirectives) this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
			doc.range = [
				0,
				endOffset,
				endOffset
			];
			this.decorate(doc, false);
			yield doc;
		}
	}
};
var BREAK = Symbol("break visit");
var SKIP = Symbol("skip children");
var REMOVE = Symbol("remove item");
/**
* Apply a visitor to a CST document or item.
*
* Walks through the tree (depth-first) starting from the root, calling a
* `visitor` function with two arguments when entering each item:
*   - `item`: The current item, which included the following members:
*     - `start: SourceToken[]` – Source tokens before the key or value,
*       possibly including its anchor or tag.
*     - `key?: Token | null` – Set for pair values. May then be `null`, if
*       the key before the `:` separator is empty.
*     - `sep?: SourceToken[]` – Source tokens between the key and the value,
*       which should include the `:` map value indicator if `value` is set.
*     - `value?: Token` – The value of a sequence item, or of a map pair.
*   - `path`: The steps from the root to the current node, as an array of
*     `['key' | 'value', number]` tuples.
*
* The return value of the visitor may be used to control the traversal:
*   - `undefined` (default): Do nothing and continue
*   - `visit.SKIP`: Do not visit the children of this token, continue with
*      next sibling
*   - `visit.BREAK`: Terminate traversal completely
*   - `visit.REMOVE`: Remove the current item, then continue with the next one
*   - `number`: Set the index of the next step. This is useful especially if
*     the index of the current token has changed.
*   - `function`: Define the next visitor for this item. After the original
*     visitor is called on item entry, next visitors are called after handling
*     a non-empty `key` and when exiting the item.
*/
function visit(cst, visitor) {
	if ("type" in cst && cst.type === "document") cst = {
		start: cst.start,
		value: cst.value
	};
	_visit(Object.freeze([]), cst, visitor);
}
/** Terminate visit traversal completely */
visit.BREAK = BREAK;
/** Do not visit the children of the current item */
visit.SKIP = SKIP;
/** Remove the current item */
visit.REMOVE = REMOVE;
/** Find the item at `path` from `cst` as the root */
visit.itemAtPath = (cst, path) => {
	let item = cst;
	for (const [field, index] of path) {
		const tok = item?.[field];
		if (tok && "items" in tok) item = tok.items[index];
		else return void 0;
	}
	return item;
};
/**
* Get the immediate parent collection of the item at `path` from `cst` as the root.
*
* Throws an error if the collection is not found, which should never happen if the item itself exists.
*/
visit.parentCollection = (cst, path) => {
	const parent = visit.itemAtPath(cst, path.slice(0, -1));
	const field = path[path.length - 1][0];
	const coll = parent?.[field];
	if (coll && "items" in coll) return coll;
	throw new Error("Parent collection not found");
};
function _visit(path, item, visitor) {
	let ctrl = visitor(item, path);
	if (typeof ctrl === "symbol") return ctrl;
	for (const field of ["key", "value"]) {
		const token = item[field];
		if (token && "items" in token) {
			for (let i = 0; i < token.items.length; ++i) {
				const ci = _visit(Object.freeze(path.concat([[field, i]])), token.items[i], visitor);
				if (typeof ci === "number") i = ci - 1;
				else if (ci === BREAK) return BREAK;
				else if (ci === REMOVE) {
					token.items.splice(i, 1);
					i -= 1;
				}
			}
			if (typeof ctrl === "function" && field === "key") ctrl = ctrl(item, path);
		}
	}
	return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
}
/** Identify the type of a lexer token. May return `null` for unknown tokens. */
function tokenType(source) {
	switch (source) {
		case "﻿": return "byte-order-mark";
		case "": return "doc-mode";
		case "": return "flow-error-end";
		case "": return "scalar";
		case "---": return "doc-start";
		case "...": return "doc-end";
		case "":
		case "\n":
		case "\r\n": return "newline";
		case "-": return "seq-item-ind";
		case "?": return "explicit-key-ind";
		case ":": return "map-value-ind";
		case "{": return "flow-map-start";
		case "}": return "flow-map-end";
		case "[": return "flow-seq-start";
		case "]": return "flow-seq-end";
		case ",": return "comma";
	}
	switch (source[0]) {
		case " ":
		case "	": return "space";
		case "#": return "comment";
		case "%": return "directive-line";
		case "*": return "alias";
		case "&": return "anchor";
		case "!": return "tag";
		case "'": return "single-quoted-scalar";
		case "\"": return "double-quoted-scalar";
		case "|":
		case ">": return "block-scalar-header";
	}
	return null;
}
function isEmpty(ch) {
	switch (ch) {
		case void 0:
		case " ":
		case "\n":
		case "\r":
		case "	": return true;
		default: return false;
	}
}
var hexDigits = /* @__PURE__ */ new Set("0123456789ABCDEFabcdef");
var tagChars = /* @__PURE__ */ new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
var flowIndicatorChars = /* @__PURE__ */ new Set(",[]{}");
var invalidAnchorChars = /* @__PURE__ */ new Set(" ,[]{}\n\r	");
var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
/**
* Splits an input string into lexical tokens, i.e. smaller strings that are
* easily identifiable by `tokens.tokenType()`.
*
* Lexing starts always in a "stream" context. Incomplete input may be buffered
* until a complete token can be emitted.
*
* In addition to slices of the original input, the following control characters
* may also be emitted:
*
* - `\x02` (Start of Text): A document starts with the next token
* - `\x18` (Cancel): Unexpected end of flow-mode (indicates an error)
* - `\x1f` (Unit Separator): Next token is a scalar value
* - `\u{FEFF}` (Byte order mark): Emitted separately outside documents
*/
var Lexer = class {
	constructor() {
		/**
		* Flag indicating whether the end of the current buffer marks the end of
		* all input
		*/
		this.atEnd = false;
		/**
		* Explicit indent set in block scalar header, as an offset from the current
		* minimum indent, so e.g. set to 1 from a header `|2+`. Set to -1 if not
		* explicitly set.
		*/
		this.blockScalarIndent = -1;
		/**
		* Block scalars that include a + (keep) chomping indicator in their header
		* include trailing empty lines, which are otherwise excluded from the
		* scalar's contents.
		*/
		this.blockScalarKeep = false;
		/** Current input */
		this.buffer = "";
		/**
		* Flag noting whether the map value indicator : can immediately follow this
		* node within a flow context.
		*/
		this.flowKey = false;
		/** Count of surrounding flow collection levels. */
		this.flowLevel = 0;
		/**
		* Minimum level of indentation required for next lines to be parsed as a
		* part of the current scalar value.
		*/
		this.indentNext = 0;
		/** Indentation level of the current line. */
		this.indentValue = 0;
		/** Position of the next \n character. */
		this.lineEndPos = null;
		/** Stores the state of the lexer if reaching the end of incpomplete input */
		this.next = null;
		/** A pointer to `buffer`; the current position of the lexer. */
		this.pos = 0;
	}
	/**
	* Generate YAML tokens from the `source` string. If `incomplete`,
	* a part of the last line may be left as a buffer for the next call.
	*
	* @returns A generator of lexical tokens
	*/
	*lex(source, incomplete = false) {
		if (source) {
			if (typeof source !== "string") throw TypeError("source is not a string");
			this.buffer = this.buffer ? this.buffer + source : source;
			this.lineEndPos = null;
		}
		this.atEnd = !incomplete;
		let next = this.next ?? "stream";
		while (next && (incomplete || this.hasChars(1))) next = yield* this.parseNext(next);
	}
	atLineEnd() {
		let i = this.pos;
		let ch = this.buffer[i];
		while (ch === " " || ch === "	") ch = this.buffer[++i];
		if (!ch || ch === "#" || ch === "\n") return true;
		if (ch === "\r") return this.buffer[i + 1] === "\n";
		return false;
	}
	charAt(n) {
		return this.buffer[this.pos + n];
	}
	continueScalar(offset) {
		let ch = this.buffer[offset];
		if (this.indentNext > 0) {
			let indent = 0;
			while (ch === " ") ch = this.buffer[++indent + offset];
			if (ch === "\r") {
				const next = this.buffer[indent + offset + 1];
				if (next === "\n" || !next && !this.atEnd) return offset + indent + 1;
			}
			return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
		}
		if (ch === "-" || ch === ".") {
			const dt = this.buffer.substr(offset, 3);
			if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3])) return -1;
		}
		return offset;
	}
	getLine() {
		let end = this.lineEndPos;
		if (typeof end !== "number" || end !== -1 && end < this.pos) {
			end = this.buffer.indexOf("\n", this.pos);
			this.lineEndPos = end;
		}
		if (end === -1) return this.atEnd ? this.buffer.substring(this.pos) : null;
		if (this.buffer[end - 1] === "\r") end -= 1;
		return this.buffer.substring(this.pos, end);
	}
	hasChars(n) {
		return this.pos + n <= this.buffer.length;
	}
	setNext(state) {
		this.buffer = this.buffer.substring(this.pos);
		this.pos = 0;
		this.lineEndPos = null;
		this.next = state;
		return null;
	}
	peek(n) {
		return this.buffer.substr(this.pos, n);
	}
	*parseNext(next) {
		switch (next) {
			case "stream": return yield* this.parseStream();
			case "line-start": return yield* this.parseLineStart();
			case "block-start": return yield* this.parseBlockStart();
			case "doc": return yield* this.parseDocument();
			case "flow": return yield* this.parseFlowCollection();
			case "quoted-scalar": return yield* this.parseQuotedScalar();
			case "block-scalar": return yield* this.parseBlockScalar();
			case "plain-scalar": return yield* this.parsePlainScalar();
		}
	}
	*parseStream() {
		let line = this.getLine();
		if (line === null) return this.setNext("stream");
		if (line[0] === "﻿") {
			yield* this.pushCount(1);
			line = line.substring(1);
		}
		if (line[0] === "%") {
			let dirEnd = line.length;
			let cs = line.indexOf("#");
			while (cs !== -1) {
				const ch = line[cs - 1];
				if (ch === " " || ch === "	") {
					dirEnd = cs - 1;
					break;
				} else cs = line.indexOf("#", cs + 1);
			}
			while (true) {
				const ch = line[dirEnd - 1];
				if (ch === " " || ch === "	") dirEnd -= 1;
				else break;
			}
			const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
			yield* this.pushCount(line.length - n);
			this.pushNewline();
			return "stream";
		}
		if (this.atLineEnd()) {
			const sp = yield* this.pushSpaces(true);
			yield* this.pushCount(line.length - sp);
			yield* this.pushNewline();
			return "stream";
		}
		yield "";
		return yield* this.parseLineStart();
	}
	*parseLineStart() {
		const ch = this.charAt(0);
		if (!ch && !this.atEnd) return this.setNext("line-start");
		if (ch === "-" || ch === ".") {
			if (!this.atEnd && !this.hasChars(4)) return this.setNext("line-start");
			const s = this.peek(3);
			if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
				yield* this.pushCount(3);
				this.indentValue = 0;
				this.indentNext = 0;
				return s === "---" ? "doc" : "stream";
			}
		}
		this.indentValue = yield* this.pushSpaces(false);
		if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1))) this.indentNext = this.indentValue;
		return yield* this.parseBlockStart();
	}
	*parseBlockStart() {
		const [ch0, ch1] = this.peek(2);
		if (!ch1 && !this.atEnd) return this.setNext("block-start");
		if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
			const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
			this.indentNext = this.indentValue + 1;
			this.indentValue += n;
			return "block-start";
		}
		return "doc";
	}
	*parseDocument() {
		yield* this.pushSpaces(true);
		const line = this.getLine();
		if (line === null) return this.setNext("doc");
		let n = yield* this.pushIndicators();
		switch (line[n]) {
			case "#": yield* this.pushCount(line.length - n);
			case void 0:
				yield* this.pushNewline();
				return yield* this.parseLineStart();
			case "{":
			case "[":
				yield* this.pushCount(1);
				this.flowKey = false;
				this.flowLevel = 1;
				return "flow";
			case "}":
			case "]":
				yield* this.pushCount(1);
				return "doc";
			case "*":
				yield* this.pushUntil(isNotAnchorChar);
				return "doc";
			case "\"":
			case "'": return yield* this.parseQuotedScalar();
			case "|":
			case ">":
				n += yield* this.parseBlockScalarHeader();
				n += yield* this.pushSpaces(true);
				yield* this.pushCount(line.length - n);
				yield* this.pushNewline();
				return yield* this.parseBlockScalar();
			default: return yield* this.parsePlainScalar();
		}
	}
	*parseFlowCollection() {
		let nl, sp;
		let indent = -1;
		do {
			nl = yield* this.pushNewline();
			if (nl > 0) {
				sp = yield* this.pushSpaces(false);
				this.indentValue = indent = sp;
			} else sp = 0;
			sp += yield* this.pushSpaces(true);
		} while (nl + sp > 0);
		const line = this.getLine();
		if (line === null) return this.setNext("flow");
		if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
			if (!(indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}"))) {
				this.flowLevel = 0;
				yield "";
				return yield* this.parseLineStart();
			}
		}
		let n = 0;
		while (line[n] === ",") {
			n += yield* this.pushCount(1);
			n += yield* this.pushSpaces(true);
			this.flowKey = false;
		}
		n += yield* this.pushIndicators();
		switch (line[n]) {
			case void 0: return "flow";
			case "#":
				yield* this.pushCount(line.length - n);
				return "flow";
			case "{":
			case "[":
				yield* this.pushCount(1);
				this.flowKey = false;
				this.flowLevel += 1;
				return "flow";
			case "}":
			case "]":
				yield* this.pushCount(1);
				this.flowKey = true;
				this.flowLevel -= 1;
				return this.flowLevel ? "flow" : "doc";
			case "*":
				yield* this.pushUntil(isNotAnchorChar);
				return "flow";
			case "\"":
			case "'":
				this.flowKey = true;
				return yield* this.parseQuotedScalar();
			case ":": {
				const next = this.charAt(1);
				if (this.flowKey || isEmpty(next) || next === ",") {
					this.flowKey = false;
					yield* this.pushCount(1);
					yield* this.pushSpaces(true);
					return "flow";
				}
			}
			default:
				this.flowKey = false;
				return yield* this.parsePlainScalar();
		}
	}
	*parseQuotedScalar() {
		const quote = this.charAt(0);
		let end = this.buffer.indexOf(quote, this.pos + 1);
		if (quote === "'") while (end !== -1 && this.buffer[end + 1] === "'") end = this.buffer.indexOf("'", end + 2);
		else while (end !== -1) {
			let n = 0;
			while (this.buffer[end - 1 - n] === "\\") n += 1;
			if (n % 2 === 0) break;
			end = this.buffer.indexOf("\"", end + 1);
		}
		const qb = this.buffer.substring(0, end);
		let nl = qb.indexOf("\n", this.pos);
		if (nl !== -1) {
			while (nl !== -1) {
				const cs = this.continueScalar(nl + 1);
				if (cs === -1) break;
				nl = qb.indexOf("\n", cs);
			}
			if (nl !== -1) end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
		}
		if (end === -1) {
			if (!this.atEnd) return this.setNext("quoted-scalar");
			end = this.buffer.length;
		}
		yield* this.pushToIndex(end + 1, false);
		return this.flowLevel ? "flow" : "doc";
	}
	*parseBlockScalarHeader() {
		this.blockScalarIndent = -1;
		this.blockScalarKeep = false;
		let i = this.pos;
		while (true) {
			const ch = this.buffer[++i];
			if (ch === "+") this.blockScalarKeep = true;
			else if (ch > "0" && ch <= "9") this.blockScalarIndent = Number(ch) - 1;
			else if (ch !== "-") break;
		}
		return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
	}
	*parseBlockScalar() {
		let nl = this.pos - 1;
		let indent = 0;
		let ch;
		loop: for (let i = this.pos; ch = this.buffer[i]; ++i) switch (ch) {
			case " ":
				indent += 1;
				break;
			case "\n":
				nl = i;
				indent = 0;
				break;
			case "\r": {
				const next = this.buffer[i + 1];
				if (!next && !this.atEnd) return this.setNext("block-scalar");
				if (next === "\n") break;
			}
			default: break loop;
		}
		if (!ch && !this.atEnd) return this.setNext("block-scalar");
		if (indent >= this.indentNext) {
			if (this.blockScalarIndent === -1) this.indentNext = indent;
			else this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
			do {
				const cs = this.continueScalar(nl + 1);
				if (cs === -1) break;
				nl = this.buffer.indexOf("\n", cs);
			} while (nl !== -1);
			if (nl === -1) {
				if (!this.atEnd) return this.setNext("block-scalar");
				nl = this.buffer.length;
			}
		}
		let i = nl + 1;
		ch = this.buffer[i];
		while (ch === " ") ch = this.buffer[++i];
		if (ch === "	") {
			while (ch === "	" || ch === " " || ch === "\r" || ch === "\n") ch = this.buffer[++i];
			nl = i - 1;
		} else if (!this.blockScalarKeep) do {
			let i = nl - 1;
			let ch = this.buffer[i];
			if (ch === "\r") ch = this.buffer[--i];
			const lastChar = i;
			while (ch === " ") ch = this.buffer[--i];
			if (ch === "\n" && i >= this.pos && i + 1 + indent > lastChar) nl = i;
			else break;
		} while (true);
		yield "";
		yield* this.pushToIndex(nl + 1, true);
		return yield* this.parseLineStart();
	}
	*parsePlainScalar() {
		const inFlow = this.flowLevel > 0;
		let end = this.pos - 1;
		let i = this.pos - 1;
		let ch;
		while (ch = this.buffer[++i]) if (ch === ":") {
			const next = this.buffer[i + 1];
			if (isEmpty(next) || inFlow && flowIndicatorChars.has(next)) break;
			end = i;
		} else if (isEmpty(ch)) {
			let next = this.buffer[i + 1];
			if (ch === "\r") {
				if (next === "\n") {
					i += 1;
					ch = "\n";
					next = this.buffer[i + 1];
				} else end = i;
			}
			if (next === "#" || inFlow && flowIndicatorChars.has(next)) break;
			if (ch === "\n") {
				const cs = this.continueScalar(i + 1);
				if (cs === -1) break;
				i = Math.max(i, cs - 2);
			}
		} else {
			if (inFlow && flowIndicatorChars.has(ch)) break;
			end = i;
		}
		if (!ch && !this.atEnd) return this.setNext("plain-scalar");
		yield "";
		yield* this.pushToIndex(end + 1, true);
		return inFlow ? "flow" : "doc";
	}
	*pushCount(n) {
		if (n > 0) {
			yield this.buffer.substr(this.pos, n);
			this.pos += n;
			return n;
		}
		return 0;
	}
	*pushToIndex(i, allowEmpty) {
		const s = this.buffer.slice(this.pos, i);
		if (s) {
			yield s;
			this.pos += s.length;
			return s.length;
		} else if (allowEmpty) yield "";
		return 0;
	}
	*pushIndicators() {
		let n = 0;
		loop: while (true) {
			switch (this.charAt(0)) {
				case "!":
					n += yield* this.pushTag();
					n += yield* this.pushSpaces(true);
					continue loop;
				case "&":
					n += yield* this.pushUntil(isNotAnchorChar);
					n += yield* this.pushSpaces(true);
					continue loop;
				case "-":
				case "?":
				case ":": {
					const inFlow = this.flowLevel > 0;
					const ch1 = this.charAt(1);
					if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
						if (!inFlow) this.indentNext = this.indentValue + 1;
						else if (this.flowKey) this.flowKey = false;
						n += yield* this.pushCount(1);
						n += yield* this.pushSpaces(true);
						continue loop;
					}
				}
			}
			break loop;
		}
		return n;
	}
	*pushTag() {
		if (this.charAt(1) === "<") {
			let i = this.pos + 2;
			let ch = this.buffer[i];
			while (!isEmpty(ch) && ch !== ">") ch = this.buffer[++i];
			return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
		} else {
			let i = this.pos + 1;
			let ch = this.buffer[i];
			while (ch) if (tagChars.has(ch)) ch = this.buffer[++i];
			else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) ch = this.buffer[i += 3];
			else break;
			return yield* this.pushToIndex(i, false);
		}
	}
	*pushNewline() {
		const ch = this.buffer[this.pos];
		if (ch === "\n") return yield* this.pushCount(1);
		else if (ch === "\r" && this.charAt(1) === "\n") return yield* this.pushCount(2);
		else return 0;
	}
	*pushSpaces(allowTabs) {
		let i = this.pos - 1;
		let ch;
		do
			ch = this.buffer[++i];
		while (ch === " " || allowTabs && ch === "	");
		const n = i - this.pos;
		if (n > 0) {
			yield this.buffer.substr(this.pos, n);
			this.pos = i;
		}
		return n;
	}
	*pushUntil(test) {
		let i = this.pos;
		let ch = this.buffer[i];
		while (!test(ch)) ch = this.buffer[++i];
		return yield* this.pushToIndex(i, false);
	}
};
/**
* Tracks newlines during parsing in order to provide an efficient API for
* determining the one-indexed `{ line, col }` position for any offset
* within the input.
*/
var LineCounter = class {
	constructor() {
		this.lineStarts = [];
		/**
		* Should be called in ascending order. Otherwise, call
		* `lineCounter.lineStarts.sort()` before calling `linePos()`.
		*/
		this.addNewLine = (offset) => this.lineStarts.push(offset);
		/**
		* Performs a binary search and returns the 1-indexed { line, col }
		* position of `offset`. If `line === 0`, `addNewLine` has never been
		* called or `offset` is before the first known newline.
		*/
		this.linePos = (offset) => {
			let low = 0;
			let high = this.lineStarts.length;
			while (low < high) {
				const mid = low + high >> 1;
				if (this.lineStarts[mid] < offset) low = mid + 1;
				else high = mid;
			}
			if (this.lineStarts[low] === offset) return {
				line: low + 1,
				col: 1
			};
			if (low === 0) return {
				line: 0,
				col: offset
			};
			const start = this.lineStarts[low - 1];
			return {
				line: low,
				col: offset - start + 1
			};
		};
	}
};
function includesToken(list, type) {
	for (let i = 0; i < list.length; ++i) if (list[i].type === type) return true;
	return false;
}
function findNonEmptyIndex(list) {
	for (let i = 0; i < list.length; ++i) switch (list[i].type) {
		case "space":
		case "comment":
		case "newline": break;
		default: return i;
	}
	return -1;
}
function isFlowToken(token) {
	switch (token?.type) {
		case "alias":
		case "scalar":
		case "single-quoted-scalar":
		case "double-quoted-scalar":
		case "flow-collection": return true;
		default: return false;
	}
}
function getPrevProps(parent) {
	switch (parent.type) {
		case "document": return parent.start;
		case "block-map": {
			const it = parent.items[parent.items.length - 1];
			return it.sep ?? it.start;
		}
		case "block-seq": return parent.items[parent.items.length - 1].start;
		/* istanbul ignore next should not happen */
		default: return [];
	}
}
/** Note: May modify input array */
function getFirstKeyStartProps(prev) {
	if (prev.length === 0) return [];
	let i = prev.length;
	loop: while (--i >= 0) switch (prev[i].type) {
		case "doc-start":
		case "explicit-key-ind":
		case "map-value-ind":
		case "seq-item-ind":
		case "newline": break loop;
	}
	while (prev[++i]?.type === "space");
	return prev.splice(i, prev.length);
}
function arrayPushArray(target, source) {
	if (source.length < 1e5) Array.prototype.push.apply(target, source);
	else for (let i = 0; i < source.length; ++i) target.push(source[i]);
}
function fixFlowSeqItems(fc) {
	if (fc.start.type === "flow-seq-start") {
		for (const it of fc.items) if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
			if (it.key) it.value = it.key;
			delete it.key;
			if (isFlowToken(it.value)) {
				if (it.value.end) arrayPushArray(it.value.end, it.sep);
				else it.value.end = it.sep;
			} else arrayPushArray(it.start, it.sep);
			delete it.sep;
		}
	}
}
/**
* A YAML concrete syntax tree (CST) parser
*
* ```ts
* const src: string = ...
* for (const token of new Parser().parse(src)) {
*   // token: Token
* }
* ```
*
* To use the parser with a user-provided lexer:
*
* ```ts
* function* parse(source: string, lexer: Lexer) {
*   const parser = new Parser()
*   for (const lexeme of lexer.lex(source))
*     yield* parser.next(lexeme)
*   yield* parser.end()
* }
*
* const src: string = ...
* const lexer = new Lexer()
* for (const token of parse(src, lexer)) {
*   // token: Token
* }
* ```
*/
var Parser = class {
	/**
	* @param onNewLine - If defined, called separately with the start position of
	*   each new line (in `parse()`, including the start of input).
	*/
	constructor(onNewLine) {
		/** If true, space and sequence indicators count as indentation */
		this.atNewLine = true;
		/** If true, next token is a scalar value */
		this.atScalar = false;
		/** Current indentation level */
		this.indent = 0;
		/** Current offset since the start of parsing */
		this.offset = 0;
		/** On the same line with a block map key */
		this.onKeyLine = false;
		/** Top indicates the node that's currently being built */
		this.stack = [];
		/** The source of the current token, set in parse() */
		this.source = "";
		/** The type of the current token, set in parse() */
		this.type = "";
		this.lexer = new Lexer();
		this.onNewLine = onNewLine;
	}
	/**
	* Parse `source` as a YAML stream.
	* If `incomplete`, a part of the last line may be left as a buffer for the next call.
	*
	* Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
	*
	* @returns A generator of tokens representing each directive, document, and other structure.
	*/
	*parse(source, incomplete = false) {
		if (this.onNewLine && this.offset === 0) this.onNewLine(0);
		for (const lexeme of this.lexer.lex(source, incomplete)) yield* this.next(lexeme);
		if (!incomplete) yield* this.end();
	}
	/**
	* Advance the parser by the `source` of one lexical token.
	*/
	*next(source) {
		this.source = source;
		if (this.atScalar) {
			this.atScalar = false;
			yield* this.step();
			this.offset += source.length;
			return;
		}
		const type = tokenType(source);
		if (!type) {
			const message = `Not a YAML token: ${source}`;
			yield* this.pop({
				type: "error",
				offset: this.offset,
				message,
				source
			});
			this.offset += source.length;
		} else if (type === "scalar") {
			this.atNewLine = false;
			this.atScalar = true;
			this.type = "scalar";
		} else {
			this.type = type;
			yield* this.step();
			switch (type) {
				case "newline":
					this.atNewLine = true;
					this.indent = 0;
					if (this.onNewLine) this.onNewLine(this.offset + source.length);
					break;
				case "space":
					if (this.atNewLine && source[0] === " ") this.indent += source.length;
					break;
				case "explicit-key-ind":
				case "map-value-ind":
				case "seq-item-ind":
					if (this.atNewLine) this.indent += source.length;
					break;
				case "doc-mode":
				case "flow-error-end": return;
				default: this.atNewLine = false;
			}
			this.offset += source.length;
		}
	}
	/** Call at end of input to push out any remaining constructions */
	*end() {
		while (this.stack.length > 0) yield* this.pop();
	}
	get sourceToken() {
		return {
			type: this.type,
			offset: this.offset,
			indent: this.indent,
			source: this.source
		};
	}
	*step() {
		const top = this.peek(1);
		if (this.type === "doc-end" && top?.type !== "doc-end") {
			while (this.stack.length > 0) yield* this.pop();
			this.stack.push({
				type: "doc-end",
				offset: this.offset,
				source: this.source
			});
			return;
		}
		if (!top) return yield* this.stream();
		switch (top.type) {
			case "document": return yield* this.document(top);
			case "alias":
			case "scalar":
			case "single-quoted-scalar":
			case "double-quoted-scalar": return yield* this.scalar(top);
			case "block-scalar": return yield* this.blockScalar(top);
			case "block-map": return yield* this.blockMap(top);
			case "block-seq": return yield* this.blockSequence(top);
			case "flow-collection": return yield* this.flowCollection(top);
			case "doc-end": return yield* this.documentEnd(top);
		}
		/* istanbul ignore next should not happen */
		yield* this.pop();
	}
	peek(n) {
		return this.stack[this.stack.length - n];
	}
	*pop(error) {
		const token = error ?? this.stack.pop();
		/* istanbul ignore if should not happen */
		if (!token) yield {
			type: "error",
			offset: this.offset,
			source: "",
			message: "Tried to pop an empty stack"
		};
		else if (this.stack.length === 0) yield token;
		else {
			const top = this.peek(1);
			if (token.type === "block-scalar") token.indent = "indent" in top ? top.indent : 0;
			else if (token.type === "flow-collection" && top.type === "document") token.indent = 0;
			if (token.type === "flow-collection") fixFlowSeqItems(token);
			switch (top.type) {
				case "document":
					top.value = token;
					break;
				case "block-scalar":
					top.props.push(token);
					break;
				case "block-map": {
					const it = top.items[top.items.length - 1];
					if (it.value) {
						top.items.push({
							start: [],
							key: token,
							sep: []
						});
						this.onKeyLine = true;
						return;
					} else if (it.sep) it.value = token;
					else {
						Object.assign(it, {
							key: token,
							sep: []
						});
						this.onKeyLine = !it.explicitKey;
						return;
					}
					break;
				}
				case "block-seq": {
					const it = top.items[top.items.length - 1];
					if (it.value) top.items.push({
						start: [],
						value: token
					});
					else it.value = token;
					break;
				}
				case "flow-collection": {
					const it = top.items[top.items.length - 1];
					if (!it || it.value) top.items.push({
						start: [],
						key: token,
						sep: []
					});
					else if (it.sep) it.value = token;
					else Object.assign(it, {
						key: token,
						sep: []
					});
					return;
				}
				/* istanbul ignore next should not happen */
				default:
					yield* this.pop();
					yield* this.pop(token);
			}
			if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
				const last = token.items[token.items.length - 1];
				if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
					if (top.type === "document") top.end = last.start;
					else top.items.push({ start: last.start });
					token.items.splice(-1, 1);
				}
			}
		}
	}
	*stream() {
		switch (this.type) {
			case "directive-line":
				yield {
					type: "directive",
					offset: this.offset,
					source: this.source
				};
				return;
			case "byte-order-mark":
			case "space":
			case "comment":
			case "newline":
				yield this.sourceToken;
				return;
			case "doc-mode":
			case "doc-start": {
				const doc = {
					type: "document",
					offset: this.offset,
					start: []
				};
				if (this.type === "doc-start") doc.start.push(this.sourceToken);
				this.stack.push(doc);
				return;
			}
		}
		yield {
			type: "error",
			offset: this.offset,
			message: `Unexpected ${this.type} token in YAML stream`,
			source: this.source
		};
	}
	*document(doc) {
		if (doc.value) return yield* this.lineEnd(doc);
		switch (this.type) {
			case "doc-start":
				if (findNonEmptyIndex(doc.start) !== -1) {
					yield* this.pop();
					yield* this.step();
				} else doc.start.push(this.sourceToken);
				return;
			case "anchor":
			case "tag":
			case "space":
			case "comment":
			case "newline":
				doc.start.push(this.sourceToken);
				return;
		}
		const bv = this.startBlockValue(doc);
		if (bv) this.stack.push(bv);
		else yield {
			type: "error",
			offset: this.offset,
			message: `Unexpected ${this.type} token in YAML document`,
			source: this.source
		};
	}
	*scalar(scalar) {
		if (this.type === "map-value-ind") {
			const start = getFirstKeyStartProps(getPrevProps(this.peek(2)));
			let sep;
			if (scalar.end) {
				sep = scalar.end;
				sep.push(this.sourceToken);
				delete scalar.end;
			} else sep = [this.sourceToken];
			const map = {
				type: "block-map",
				offset: scalar.offset,
				indent: scalar.indent,
				items: [{
					start,
					key: scalar,
					sep
				}]
			};
			this.onKeyLine = true;
			this.stack[this.stack.length - 1] = map;
		} else yield* this.lineEnd(scalar);
	}
	*blockScalar(scalar) {
		switch (this.type) {
			case "space":
			case "comment":
			case "newline":
				scalar.props.push(this.sourceToken);
				return;
			case "scalar":
				scalar.source = this.source;
				this.atNewLine = true;
				this.indent = 0;
				if (this.onNewLine) {
					let nl = this.source.indexOf("\n") + 1;
					while (nl !== 0) {
						this.onNewLine(this.offset + nl);
						nl = this.source.indexOf("\n", nl) + 1;
					}
				}
				yield* this.pop();
				break;
			/* istanbul ignore next should not happen */
			default:
				yield* this.pop();
				yield* this.step();
		}
	}
	*blockMap(map) {
		const it = map.items[map.items.length - 1];
		switch (this.type) {
			case "newline":
				this.onKeyLine = false;
				if (it.value) {
					const end = "end" in it.value ? it.value.end : void 0;
					if ((Array.isArray(end) ? end[end.length - 1] : void 0)?.type === "comment") end?.push(this.sourceToken);
					else map.items.push({ start: [this.sourceToken] });
				} else if (it.sep) it.sep.push(this.sourceToken);
				else it.start.push(this.sourceToken);
				return;
			case "space":
			case "comment":
				if (it.value) map.items.push({ start: [this.sourceToken] });
				else if (it.sep) it.sep.push(this.sourceToken);
				else {
					if (this.atIndentedComment(it.start, map.indent)) {
						const end = map.items[map.items.length - 2]?.value?.end;
						if (Array.isArray(end)) {
							arrayPushArray(end, it.start);
							end.push(this.sourceToken);
							map.items.pop();
							return;
						}
					}
					it.start.push(this.sourceToken);
				}
				return;
		}
		if (this.indent >= map.indent) {
			const atMapIndent = !this.onKeyLine && this.indent === map.indent;
			const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
			let start = [];
			if (atNextItem && it.sep && !it.value) {
				const nl = [];
				for (let i = 0; i < it.sep.length; ++i) {
					const st = it.sep[i];
					switch (st.type) {
						case "newline":
							nl.push(i);
							break;
						case "space": break;
						case "comment":
							if (st.indent > map.indent) nl.length = 0;
							break;
						default: nl.length = 0;
					}
				}
				if (nl.length >= 2) start = it.sep.splice(nl[1]);
			}
			switch (this.type) {
				case "anchor":
				case "tag":
					if (atNextItem || it.value) {
						start.push(this.sourceToken);
						map.items.push({ start });
						this.onKeyLine = true;
					} else if (it.sep) it.sep.push(this.sourceToken);
					else it.start.push(this.sourceToken);
					return;
				case "explicit-key-ind":
					if (!it.sep && !it.explicitKey) {
						it.start.push(this.sourceToken);
						it.explicitKey = true;
					} else if (atNextItem || it.value) {
						start.push(this.sourceToken);
						map.items.push({
							start,
							explicitKey: true
						});
					} else this.stack.push({
						type: "block-map",
						offset: this.offset,
						indent: this.indent,
						items: [{
							start: [this.sourceToken],
							explicitKey: true
						}]
					});
					this.onKeyLine = true;
					return;
				case "map-value-ind":
					if (it.explicitKey) {
						if (!it.sep) {
							if (includesToken(it.start, "newline")) Object.assign(it, {
								key: null,
								sep: [this.sourceToken]
							});
							else {
								const start = getFirstKeyStartProps(it.start);
								this.stack.push({
									type: "block-map",
									offset: this.offset,
									indent: this.indent,
									items: [{
										start,
										key: null,
										sep: [this.sourceToken]
									}]
								});
							}
						} else if (it.value) map.items.push({
							start: [],
							key: null,
							sep: [this.sourceToken]
						});
						else if (includesToken(it.sep, "map-value-ind")) this.stack.push({
							type: "block-map",
							offset: this.offset,
							indent: this.indent,
							items: [{
								start,
								key: null,
								sep: [this.sourceToken]
							}]
						});
						else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
							const start = getFirstKeyStartProps(it.start);
							const key = it.key;
							const sep = it.sep;
							sep.push(this.sourceToken);
							delete it.key;
							delete it.sep;
							this.stack.push({
								type: "block-map",
								offset: this.offset,
								indent: this.indent,
								items: [{
									start,
									key,
									sep
								}]
							});
						} else if (start.length > 0) it.sep = it.sep.concat(start, this.sourceToken);
						else it.sep.push(this.sourceToken);
					} else if (!it.sep) Object.assign(it, {
						key: null,
						sep: [this.sourceToken]
					});
					else if (it.value || atNextItem) map.items.push({
						start,
						key: null,
						sep: [this.sourceToken]
					});
					else if (includesToken(it.sep, "map-value-ind")) this.stack.push({
						type: "block-map",
						offset: this.offset,
						indent: this.indent,
						items: [{
							start: [],
							key: null,
							sep: [this.sourceToken]
						}]
					});
					else it.sep.push(this.sourceToken);
					this.onKeyLine = true;
					return;
				case "alias":
				case "scalar":
				case "single-quoted-scalar":
				case "double-quoted-scalar": {
					const fs = this.flowScalar(this.type);
					if (atNextItem || it.value) {
						map.items.push({
							start,
							key: fs,
							sep: []
						});
						this.onKeyLine = true;
					} else if (it.sep) this.stack.push(fs);
					else {
						Object.assign(it, {
							key: fs,
							sep: []
						});
						this.onKeyLine = true;
					}
					return;
				}
				default: {
					const bv = this.startBlockValue(map);
					if (bv) {
						if (bv.type === "block-seq") {
							if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
								yield* this.pop({
									type: "error",
									offset: this.offset,
									message: "Unexpected block-seq-ind on same line with key",
									source: this.source
								});
								return;
							}
						} else if (atMapIndent) map.items.push({ start });
						this.stack.push(bv);
						return;
					}
				}
			}
		}
		yield* this.pop();
		yield* this.step();
	}
	*blockSequence(seq) {
		const it = seq.items[seq.items.length - 1];
		switch (this.type) {
			case "newline":
				if (it.value) {
					const end = "end" in it.value ? it.value.end : void 0;
					if ((Array.isArray(end) ? end[end.length - 1] : void 0)?.type === "comment") end?.push(this.sourceToken);
					else seq.items.push({ start: [this.sourceToken] });
				} else it.start.push(this.sourceToken);
				return;
			case "space":
			case "comment":
				if (it.value) seq.items.push({ start: [this.sourceToken] });
				else {
					if (this.atIndentedComment(it.start, seq.indent)) {
						const end = seq.items[seq.items.length - 2]?.value?.end;
						if (Array.isArray(end)) {
							arrayPushArray(end, it.start);
							end.push(this.sourceToken);
							seq.items.pop();
							return;
						}
					}
					it.start.push(this.sourceToken);
				}
				return;
			case "anchor":
			case "tag":
				if (it.value || this.indent <= seq.indent) break;
				it.start.push(this.sourceToken);
				return;
			case "seq-item-ind":
				if (this.indent !== seq.indent) break;
				if (it.value || includesToken(it.start, "seq-item-ind")) seq.items.push({ start: [this.sourceToken] });
				else it.start.push(this.sourceToken);
				return;
		}
		if (this.indent > seq.indent) {
			const bv = this.startBlockValue(seq);
			if (bv) {
				this.stack.push(bv);
				return;
			}
		}
		yield* this.pop();
		yield* this.step();
	}
	*flowCollection(fc) {
		const it = fc.items[fc.items.length - 1];
		if (this.type === "flow-error-end") {
			let top;
			do {
				yield* this.pop();
				top = this.peek(1);
			} while (top?.type === "flow-collection");
		} else if (fc.end.length === 0) {
			switch (this.type) {
				case "comma":
				case "explicit-key-ind":
					if (!it || it.sep) fc.items.push({ start: [this.sourceToken] });
					else it.start.push(this.sourceToken);
					return;
				case "map-value-ind":
					if (!it || it.value) fc.items.push({
						start: [],
						key: null,
						sep: [this.sourceToken]
					});
					else if (it.sep) it.sep.push(this.sourceToken);
					else Object.assign(it, {
						key: null,
						sep: [this.sourceToken]
					});
					return;
				case "space":
				case "comment":
				case "newline":
				case "anchor":
				case "tag":
					if (!it || it.value) fc.items.push({ start: [this.sourceToken] });
					else if (it.sep) it.sep.push(this.sourceToken);
					else it.start.push(this.sourceToken);
					return;
				case "alias":
				case "scalar":
				case "single-quoted-scalar":
				case "double-quoted-scalar": {
					const fs = this.flowScalar(this.type);
					if (!it || it.value) fc.items.push({
						start: [],
						key: fs,
						sep: []
					});
					else if (it.sep) this.stack.push(fs);
					else Object.assign(it, {
						key: fs,
						sep: []
					});
					return;
				}
				case "flow-map-end":
				case "flow-seq-end":
					fc.end.push(this.sourceToken);
					return;
			}
			const bv = this.startBlockValue(fc);
			/* istanbul ignore else should not happen */
			if (bv) this.stack.push(bv);
			else {
				yield* this.pop();
				yield* this.step();
			}
		} else {
			const parent = this.peek(2);
			if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
				yield* this.pop();
				yield* this.step();
			} else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
				const start = getFirstKeyStartProps(getPrevProps(parent));
				fixFlowSeqItems(fc);
				const sep = fc.end.splice(1, fc.end.length);
				sep.push(this.sourceToken);
				const map = {
					type: "block-map",
					offset: fc.offset,
					indent: fc.indent,
					items: [{
						start,
						key: fc,
						sep
					}]
				};
				this.onKeyLine = true;
				this.stack[this.stack.length - 1] = map;
			} else yield* this.lineEnd(fc);
		}
	}
	flowScalar(type) {
		if (this.onNewLine) {
			let nl = this.source.indexOf("\n") + 1;
			while (nl !== 0) {
				this.onNewLine(this.offset + nl);
				nl = this.source.indexOf("\n", nl) + 1;
			}
		}
		return {
			type,
			offset: this.offset,
			indent: this.indent,
			source: this.source
		};
	}
	startBlockValue(parent) {
		switch (this.type) {
			case "alias":
			case "scalar":
			case "single-quoted-scalar":
			case "double-quoted-scalar": return this.flowScalar(this.type);
			case "block-scalar-header": return {
				type: "block-scalar",
				offset: this.offset,
				indent: this.indent,
				props: [this.sourceToken],
				source: ""
			};
			case "flow-map-start":
			case "flow-seq-start": return {
				type: "flow-collection",
				offset: this.offset,
				indent: this.indent,
				start: this.sourceToken,
				items: [],
				end: []
			};
			case "seq-item-ind": return {
				type: "block-seq",
				offset: this.offset,
				indent: this.indent,
				items: [{ start: [this.sourceToken] }]
			};
			case "explicit-key-ind": {
				this.onKeyLine = true;
				const start = getFirstKeyStartProps(getPrevProps(parent));
				start.push(this.sourceToken);
				return {
					type: "block-map",
					offset: this.offset,
					indent: this.indent,
					items: [{
						start,
						explicitKey: true
					}]
				};
			}
			case "map-value-ind": {
				this.onKeyLine = true;
				const start = getFirstKeyStartProps(getPrevProps(parent));
				return {
					type: "block-map",
					offset: this.offset,
					indent: this.indent,
					items: [{
						start,
						key: null,
						sep: [this.sourceToken]
					}]
				};
			}
		}
		return null;
	}
	atIndentedComment(start, indent) {
		if (this.type !== "comment") return false;
		if (this.indent <= indent) return false;
		return start.every((st) => st.type === "newline" || st.type === "space");
	}
	*documentEnd(docEnd) {
		if (this.type !== "doc-mode") {
			if (docEnd.end) docEnd.end.push(this.sourceToken);
			else docEnd.end = [this.sourceToken];
			if (this.type === "newline") yield* this.pop();
		}
	}
	*lineEnd(token) {
		switch (this.type) {
			case "comma":
			case "doc-start":
			case "doc-end":
			case "flow-seq-end":
			case "flow-map-end":
			case "map-value-ind":
				yield* this.pop();
				yield* this.step();
				break;
			case "newline": this.onKeyLine = false;
			default:
				if (token.end) token.end.push(this.sourceToken);
				else token.end = [this.sourceToken];
				if (this.type === "newline") yield* this.pop();
		}
	}
};
function parseOptions(options) {
	const prettyErrors = options.prettyErrors !== false;
	return {
		lineCounter: options.lineCounter || prettyErrors && new LineCounter() || null,
		prettyErrors
	};
}
/** Parse an input string into a single YAML.Document */
function parseDocument(source, options = {}) {
	const { lineCounter, prettyErrors } = parseOptions(options);
	const parser = new Parser(lineCounter?.addNewLine);
	const composer = new Composer(options);
	let doc = null;
	for (const _doc of composer.compose(parser.parse(source), true, source.length)) if (!doc) doc = _doc;
	else if (doc.options.logLevel !== "silent") {
		doc.errors.push(new YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
		break;
	}
	if (prettyErrors && lineCounter) {
		doc.errors.forEach(prettifyError(source, lineCounter));
		doc.warnings.forEach(prettifyError(source, lineCounter));
	}
	return doc;
}
var PARSE_LIMITS$1 = {
	maxInputBytes: 262144,
	maxDepth: 64,
	maxNodes: 5e4,
	maxAliases: 0
};
var SIMPLE_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/u;
function nullValue() {
	return {
		kind: "scalar",
		value: null
	};
}
function renderYaml(fragment, keyOrder = "preserve") {
	return renderYamlValue(toValue(fragment), 0, keyOrder);
}
function toValue(fragment) {
	switch (fragment.kind) {
		case "empty": return null;
		case "scalar": return fragment.value;
		case "pair": return { [fragment.key]: toValue(fragment.value) };
		case "map": return Object.fromEntries(fragment.entries.map((entry) => [entry.key, toValue(entry.value)]));
		case "sequence": return fragment.items.map(toValue);
		case "concat": return mergeTopLevelValues(fragment.children);
	}
}
function parseData(source, format = "auto", { jsonObjects = "legacy-fragment" } = {}) {
	const selectedFormat = resolveFormat(source, format);
	const inputDiagnostic = validateInputSize(source);
	if (inputDiagnostic !== null) return failure(selectedFormat, inputDiagnostic);
	return selectedFormat === "json" ? parseJson(source, jsonObjects === "json") : parseYaml(source);
}
/** Convert only finite, acyclic JSON values through the canonical fragment builder. */
function fromValue(value, { enforceLimits = true } = {}) {
	const active = /* @__PURE__ */ new Set();
	let nodes = 0;
	const check = (item, depth) => {
		if (++nodes > PARSE_LIMITS$1.maxNodes && enforceLimits) throw new TypeError("Value exceeds the maximum node count.");
		if (depth > PARSE_LIMITS$1.maxDepth && enforceLimits) throw new TypeError("Value exceeds the maximum nesting depth.");
		if (item === null || typeof item === "string" || typeof item === "boolean" || typeof item === "number" && Number.isFinite(item)) return;
		if (typeof item !== "object") throw new TypeError("Value must contain only finite JSON data.");
		if (active.has(item)) throw new TypeError("Cyclic JSON values are not supported.");
		if (!Array.isArray(item) && Object.getPrototypeOf(item) !== Object.prototype && Object.getPrototypeOf(item) !== null) throw new TypeError("JSON objects must be plain objects.");
		if (Array.isArray(item)) {
			for (let index = 0; index < item.length; index++) if (!Object.hasOwn(item, index)) throw new TypeError("Sparse arrays are not JSON values.");
		}
		active.add(item);
		for (const key of Object.keys(item)) {
			const descriptor = Object.getOwnPropertyDescriptor(item, key);
			if (!Object.hasOwn(descriptor, "value")) throw new TypeError("JSON properties cannot be accessors.");
			check(descriptor.value, depth + 1);
		}
		active.delete(item);
	};
	check(value, 0);
	return fragmentFromUnknown(value, {
		nodes: 0,
		limited: enforceLimits
	}, 0);
}
function mergeTopLevelValues(children) {
	const values = children.filter((child) => child.kind !== "empty").map(toValue);
	if (values.length === 0) return null;
	if (values.every(isPlainObject)) return Object.assign({}, ...values);
	return values;
}
function renderYamlValue(value, indent, keyOrder) {
	if (isPlainObject(value)) {
		const entries = Object.entries(value);
		if (keyOrder === "unicode") entries.sort(([a], [b]) => compareKeyCodePoints(a, b));
		if (entries.length === 0) return `${spaces(indent)}{}`;
		return entries.map(([key, entryValue]) => renderValuePair(key, entryValue, indent, keyOrder)).join("\n");
	}
	if (isDataArray(value)) {
		if (value.length === 0) return `${spaces(indent)}[]`;
		return value.map((item) => renderSequenceItem(item, indent, keyOrder)).join("\n");
	}
	return `${spaces(indent)}${renderScalar(value)}`;
}
function renderValuePair(key, value, indent, keyOrder) {
	const prefix = `${spaces(indent)}${renderKey(key)}:`;
	if (!isPlainObject(value) && !isDataArray(value)) return `${prefix} ${renderScalar(value)}`;
	return `${prefix}\n${renderYamlValue(value, indent + 2, keyOrder)}`;
}
function renderSequenceItem(item, indent, keyOrder) {
	const prefix = `${spaces(indent)}-`;
	if (!isPlainObject(item) && !isDataArray(item)) return `${prefix} ${renderScalar(item)}`;
	return `${prefix}\n${renderYamlValue(item, indent + 2, keyOrder)}`;
}
function renderKey(key) {
	return SIMPLE_KEY_PATTERN.test(key) ? key : JSON.stringify(key);
}
function renderScalar(value) {
	if (value === null) return "null";
	if (typeof value === "boolean") return value ? "true" : "false";
	if (typeof value === "number") return String(value);
	return JSON.stringify(value);
}
function formatErrorMessage(error) {
	return error instanceof Error ? error.message : String(error);
}
function parseJson(source, nativeJsonObjects = false) {
	const errors = [];
	const value = parse$1(source, errors, {
		allowEmptyContent: false,
		allowTrailingComma: false,
		disallowComments: true
	});
	const syntaxError = errors[0];
	if (syntaxError !== void 0) return failure("json", {
		code: "INVALID_JSON",
		message: printParseErrorCode(syntaxError.error),
		...positionAt(source, syntaxError.offset)
	});
	try {
		return {
			success: true,
			format: "json",
			fragment: fragmentFromUnknown(nativeJsonObjects ? JSON.parse(source) : value, { nodes: 0 }, 0),
			diagnostic: null
		};
	} catch (error) {
		if (error instanceof ParseLimitError) return failure("json", error.diagnostic);
		return failure("json", {
			code: nativeJsonObjects && error instanceof SyntaxError ? "INVALID_JSON" : "INVALID_JSON_VALUE",
			message: formatErrorMessage(error),
			line: 0,
			column: 0
		});
	}
}
function parseYaml(source) {
	const lineCounter = new LineCounter();
	const document = parseDocument(source, {
		lineCounter,
		prettyErrors: false,
		schema: "core",
		uniqueKeys: true
	});
	const error = document.errors[0];
	if (error !== void 0) {
		const offset = error.pos[0];
		return failure("yaml", {
			code: error.code,
			message: error.message,
			...yamlPosition(lineCounter, offset)
		});
	}
	const warning = document.warnings[0];
	if (warning !== void 0) return failure("yaml", {
		code: warning.code,
		message: warning.message,
		...yamlPosition(lineCounter, warning.pos[0])
	});
	try {
		return {
			success: true,
			format: "yaml",
			fragment: fragmentFromYamlNode(document.contents, { nodes: 0 }, 0, lineCounter),
			diagnostic: null
		};
	} catch (caught) {
		if (caught instanceof ParseLimitError) return failure("yaml", caught.diagnostic);
		return failure("yaml", {
			code: "INVALID_YAML_VALUE",
			message: formatErrorMessage(caught),
			line: 0,
			column: 0
		});
	}
}
function fragmentFromUnknown(value, budget, depth) {
	consumeBudget(budget, depth);
	if (value === null || typeof value === "string" || typeof value === "boolean") return {
		kind: "scalar",
		value
	};
	if (typeof value === "number" && Number.isFinite(value)) return {
		kind: "scalar",
		value
	};
	if (Array.isArray(value)) return {
		kind: "sequence",
		items: value.map((item) => fragmentFromUnknown(item, budget, depth + 1))
	};
	if (typeof value === "object") return {
		kind: "map",
		entries: Object.entries(value).map(([key, item]) => ({
			kind: "pair",
			key,
			value: fragmentFromUnknown(item, budget, depth + 1)
		}))
	};
	throw new TypeError("Parsed data contains an unsupported value.");
}
function fragmentFromYamlNode(node, budget, depth, lineCounter) {
	consumeBudget(budget, depth, nodePosition(node, lineCounter));
	if (node === null) return nullValue();
	if (isAlias(node)) throw new ParseLimitError({
		code: "YAML_ALIAS_NOT_ALLOWED",
		message: `YAML aliases are disabled (maximum ${PARSE_LIMITS$1.maxAliases}).`,
		...nodePosition(node, lineCounter)
	});
	if (isScalar(node)) {
		const value = node.value;
		if (value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value)) return {
			kind: "scalar",
			value
		};
		throw new TypeError("Parsed YAML contains an unsupported scalar value.");
	}
	if (isSeq(node)) return {
		kind: "sequence",
		items: node.items.map((item) => fragmentFromYamlNode(item, budget, depth + 1, lineCounter))
	};
	if (isMap(node)) return {
		kind: "map",
		entries: node.items.map((item) => yamlPairToFragment(item, budget, depth, lineCounter))
	};
	throw new TypeError("Parsed YAML contains an unsupported node type.");
}
function yamlPairToFragment(item, budget, depth, lineCounter) {
	if (!isScalar(item.key) || typeof item.key.value !== "string") throw new ParseLimitError({
		code: "YAML_NON_STRING_KEY",
		message: "YAML map keys must be strings.",
		...nodePosition(item.key, lineCounter)
	});
	return {
		kind: "pair",
		key: item.key.value,
		value: fragmentFromYamlNode(item.value, budget, depth + 1, lineCounter)
	};
}
function consumeBudget(budget, depth, position = {
	line: 0,
	column: 0
}) {
	if (budget.limited !== false && depth > PARSE_LIMITS$1.maxDepth) throw new ParseLimitError({
		code: "MAX_DEPTH_EXCEEDED",
		message: `Parsed data exceeds the maximum nesting depth of ${PARSE_LIMITS$1.maxDepth}.`,
		...position
	});
	budget.nodes += 1;
	if (budget.limited !== false && budget.nodes > PARSE_LIMITS$1.maxNodes) throw new ParseLimitError({
		code: "MAX_NODES_EXCEEDED",
		message: `Parsed data exceeds the maximum node count of ${PARSE_LIMITS$1.maxNodes}.`,
		...position
	});
}
function validateInputSize(source) {
	const bytes = new TextEncoder().encode(source).byteLength;
	if (bytes <= PARSE_LIMITS$1.maxInputBytes) return null;
	return {
		code: "MAX_INPUT_BYTES_EXCEEDED",
		message: `Input is ${bytes} bytes; the maximum is ${PARSE_LIMITS$1.maxInputBytes} bytes.`,
		line: 0,
		column: 0
	};
}
function resolveFormat(source, format) {
	if (format === "json" || format === "yaml") return format;
	const errors = [];
	parse$1(source, errors, {
		allowEmptyContent: false,
		allowTrailingComma: false,
		disallowComments: true
	});
	return errors.length === 0 ? "json" : "yaml";
}
function failure(format, diagnostic) {
	return {
		success: false,
		format,
		fragment: null,
		diagnostic
	};
}
function positionAt(source, offset) {
	const lines = source.slice(0, Math.max(0, offset)).split("\n");
	return {
		line: lines.length,
		column: (lines.at(-1)?.length ?? 0) + 1
	};
}
function nodePosition(node, lineCounter) {
	if (typeof node !== "object" || node === null || !("range" in node)) return {
		line: 0,
		column: 0
	};
	const range = node.range;
	const offset = Array.isArray(range) && typeof range[0] === "number" ? range[0] : void 0;
	return offset === void 0 ? {
		line: 0,
		column: 0
	} : yamlPosition(lineCounter, offset);
}
function yamlPosition(lineCounter, offset) {
	const { line, col } = lineCounter.linePos(offset);
	return {
		line,
		column: col
	};
}
var ParseLimitError = class extends Error {
	constructor(diagnostic) {
		super(diagnostic.message);
		this.diagnostic = diagnostic;
		this.name = "ParseLimitError";
	}
};
function isPlainObject(value) {
	return typeof value === "object" && value !== null && !isDataArray(value);
}
function isDataArray(value) {
	return Array.isArray(value);
}
function spaces(count) {
	return " ".repeat(count);
}
function compareKeyCodePoints(left, right) {
	const a = Array.from(left), b = Array.from(right);
	for (let i = 0; i < Math.min(a.length, b.length); i++) {
		const difference = a[i].codePointAt(0) - b[i].codePointAt(0);
		if (difference) return difference;
	}
	return a.length - b.length;
}
/** Parse through the existing bounded fragment parser; source text remains the owner's data. */
function parseValue(source, format = "auto") {
	const parsed = parseData(source, format, { jsonObjects: "json" });
	return parsed.success ? {
		success: true,
		format: parsed.format,
		value: toValue(parsed.fragment),
		diagnostic: null
	} : {
		success: false,
		format: parsed.format,
		value: null,
		diagnostic: parsed.diagnostic
	};
}
/** Serialization is explicit and never replaces a document's preserved source implicitly. */
function serializeValue(value, policy) {
	if (!policy || !["json", "yaml"].includes(policy.format) || !["preserve", "unicode"].includes(policy.keyOrder)) throw new TypeError("An explicit format and key ordering policy are required.");
	if (policy.indent !== void 0 && (!Number.isInteger(policy.indent) || policy.indent < 0 || policy.indent > 10)) throw new TypeError("JSON indentation must be an integer from 0 to 10.");
	const ordered = toValue(fromValue(value, { enforceLimits: policy.enforceValueLimits ?? true }));
	return (policy.format === "json" ? stringify(ordered, policy.indent ?? 2, policy.keyOrder) : renderYaml(fromValue(ordered, { enforceLimits: policy.enforceValueLimits ?? true }), policy.keyOrder)) + (policy.trailingNewline ?? policy.format === "json" ? "\n" : "");
}
function compare(left, right) {
	const a = Array.from(left), b = Array.from(right);
	for (let i = 0; i < Math.min(a.length, b.length); i++) {
		const difference = a[i].codePointAt(0) - b[i].codePointAt(0);
		if (difference) return difference;
	}
	return a.length - b.length;
}
function stringify(value, indent, ordering, level = 0) {
	const pretty = indent > 0;
	const padding = (depth) => " ".repeat(indent * depth);
	const render = (item) => stringify(item, indent, ordering, level + 1);
	if (Array.isArray(value)) {
		const entries = value.map(render);
		return entries.length ? "[" + (pretty ? "\n" + padding(level + 1) : "") + entries.join(pretty ? ",\n" + padding(level + 1) : ",") + (pretty ? "\n" + padding(level) : "") + "]" : "[]";
	}
	if (value !== null && typeof value === "object") {
		const keys = Object.keys(value);
		if (ordering === "unicode") keys.sort(compare);
		const entries = keys.map((key) => JSON.stringify(key) + (pretty ? ": " : ":") + render(value[key]));
		return entries.length ? "{" + (pretty ? "\n" + padding(level + 1) : "") + entries.join(pretty ? ",\n" + padding(level + 1) : ",") + (pretty ? "\n" + padding(level) : "") + "}" : "{}";
	}
	return JSON.stringify(value);
}
var PARSE_LIMITS = {
	maxInputBytes: PARSE_LIMITS$1.maxInputBytes,
	maxDepth: PARSE_LIMITS$1.maxDepth,
	maxNodes: PARSE_LIMITS$1.maxNodes
};
function parse(source, format) {
	const parsed = parseValue(source, format);
	if (parsed.success) return parsed.value;
	const diagnostic = parsed.diagnostic;
	if (diagnostic.code === "MAX_INPUT_BYTES_EXCEEDED") throw new StructuredDataError("PARSE_LIMIT_EXCEEDED", `Input is ${new TextEncoder().encode(source).byteLength} bytes; maximum is ${PARSE_LIMITS.maxInputBytes}.`);
	if (diagnostic.code === "MAX_DEPTH_EXCEEDED") throw new StructuredDataError("PARSE_LIMIT_EXCEEDED", `Data exceeds maximum nesting depth ${PARSE_LIMITS.maxDepth}.`);
	if (diagnostic.code === "MAX_NODES_EXCEEDED") throw new StructuredDataError("PARSE_LIMIT_EXCEEDED", `Data exceeds maximum node count ${PARSE_LIMITS.maxNodes}.`);
	if (format === "json") throw new StructuredDataError("INVALID_JSON", diagnostic.code === "INVALID_JSON_VALUE" ? "JSON contains an unsupported value." : "Input must be valid JSON.");
	const ownerMessage = {
		YAML_ALIAS_NOT_ALLOWED: "YAML aliases are not allowed.",
		YAML_NON_STRING_KEY: "YAML map keys must be strings."
	};
	if (ownerMessage[diagnostic.code]) throw new StructuredDataError("INVALID_YAML", ownerMessage[diagnostic.code]);
	if (diagnostic.code === "INVALID_YAML_VALUE") throw new StructuredDataError("INVALID_YAML", diagnostic.message.replace(/^Parsed YAML/, "YAML"));
	throw new StructuredDataError("INVALID_YAML", `${diagnostic.code} at line ${diagnostic.line}, column ${diagnostic.column}: ${diagnostic.message}`);
}
function parseJsonDocument(source) {
	return parse(source, "json");
}
function parseYamlDocument(source) {
	return parse(source, "yaml");
}
function renderJsonDocument(value) {
	return serializeValue(value, {
		format: "json",
		keyOrder: "unicode",
		indent: 0,
		trailingNewline: false,
		enforceValueLimits: false
	});
}
function renderYamlDocument(value) {
	return serializeValue(value, {
		format: "yaml",
		keyOrder: "unicode",
		trailingNewline: false,
		enforceValueLimits: false
	});
}
function checkSize(root) {
	let count = 0;
	function visit(value, depth) {
		if (depth > PARSE_LIMITS.maxDepth || ++count > PARSE_LIMITS.maxNodes) throw new StructuredDataError("PARSE_LIMIT_EXCEEDED", "Updated value exceeds depth or node limit.");
		if (value !== null && typeof value === "object") for (const child of Object.values(value)) visit(child, depth + 1);
	}
	visit(root, 0);
}
function position(raw, max) {
	const n = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
	if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > max) throw new StructuredDataError("INDEX_OUT_OF_RANGE", "Expected a zero-based array index.");
	return n;
}
/** Return the original root for a valid identity swap, without issuing a revision. */
function editArray(root, path, edit) {
	const array = getAtPath(root, path);
	if (!Array.isArray(array)) throw new StructuredDataError("TYPE_MISMATCH", "Expected an array.");
	const next = array.slice();
	if (edit.kind === "swap") {
		const a = position(edit.a, array.length - 1);
		const b = position(edit.b, array.length - 1);
		if (a === b) return root;
		next[a] = array[b];
		next[b] = array[a];
	} else {
		const index = edit.kind === "append" ? array.length : position(edit.index, array.length);
		next.splice(index, 0, edit.value);
	}
	return setAtPath(root, path, next);
}
/**
* A small JSON Schema validator for function arguments and returns. It interprets the schema at run time and
* never generates code, so it also works where `eval` is unavailable (for example Cloudflare Workers).
*
* Supported keywords: type, properties, required, additionalProperties (boolean), items, enum,
* const, minimum, maximum, minLength, maxLength, minItems, maxItems. Other keywords, such as
* description and title, are ignored.
*
* `x-function` marks a value that must be a function. Only its form is checked here; whether a given function
* fits needs the functions of the project, see `function-reference.ts`.
*/
var FUNCTION_TYPE_KEYWORD = "x-function";
function validateAgainstSchema(value, schema, path = "$") {
	const rule = asRecord$2(schema);
	if (!rule) throw new Error(`${path} must be a JSON Schema object`);
	assertSchemaNode(rule, path);
	return validateValue(value, rule, path);
}
/** Reject malformed schemas before a function definition or call can use them. */
function validateSchemaDefinition(schema, label = "schema") {
	const rule = asRecord$2(schema);
	if (!rule) throw new Error(`${label} must be a JSON object`);
	assertSchemaNode(rule, label);
}
function validateValue(value, rule, path) {
	const errors = [];
	if (rule.type !== void 0) {
		const types = Array.isArray(rule.type) ? rule.type : [rule.type];
		if (!types.some((type) => matchesType(value, type))) return [`${path} must be ${types.join(" or ")}`];
	}
	if (Array.isArray(rule.enum) && !rule.enum.some((candidate) => deepEqual(candidate, value))) errors.push(`${path} must be one of ${rule.enum.map((item) => JSON.stringify(item)).join(", ")}`);
	if ("const" in rule && !deepEqual(rule.const, value)) errors.push(`${path} must be ${JSON.stringify(rule.const)}`);
	if (typeof value === "number") {
		if (typeof rule.minimum === "number" && value < rule.minimum) errors.push(`${path} must be >= ${rule.minimum}`);
		if (typeof rule.maximum === "number" && value > rule.maximum) errors.push(`${path} must be <= ${rule.maximum}`);
	}
	if (typeof value === "string") {
		const length = [...value].length;
		if (typeof rule.minLength === "number" && length < rule.minLength) errors.push(`${path} must have at least ${rule.minLength} characters`);
		if (typeof rule.maxLength === "number" && length > rule.maxLength) errors.push(`${path} must have at most ${rule.maxLength} characters`);
	}
	if (Array.isArray(value)) {
		if (typeof rule.minItems === "number" && value.length < rule.minItems) errors.push(`${path} must have at least ${rule.minItems} items`);
		if (typeof rule.maxItems === "number" && value.length > rule.maxItems) errors.push(`${path} must have at most ${rule.maxItems} items`);
		if (rule.items !== void 0) value.forEach((item, index) => errors.push(...validateValue(item, rule.items, `${path}[${index}]`)));
	}
	const object = asRecord$2(value);
	if (object) {
		const properties = asRecord$2(rule.properties) ?? {};
		if (Array.isArray(rule.required)) {
			for (const name of rule.required) if (typeof name === "string" && !Object.hasOwn(object, name)) errors.push(`${path}.${name} is required`);
		}
		for (const [name, child] of Object.entries(object)) if (Object.hasOwn(properties, name)) errors.push(...validateValue(child, properties[name], `${path}.${name}`));
		else if (rule.additionalProperties === false) errors.push(`${path}.${name} is not allowed`);
	}
	return errors;
}
function assertSchemaNode(rule, path) {
	const validTypes = /* @__PURE__ */ new Set([
		"object",
		"array",
		"string",
		"number",
		"integer",
		"boolean",
		"null"
	]);
	if (rule.type !== void 0) {
		const types = Array.isArray(rule.type) ? rule.type : [rule.type];
		if (types.length === 0 || types.some((type) => typeof type !== "string" || !validTypes.has(type))) throw new Error(`${path}.type must be a supported JSON Schema type or non-empty type array`);
	}
	if (rule.properties !== void 0) {
		const properties = asRecord$2(rule.properties);
		if (!properties) throw new Error(`${path}.properties must be an object`);
		for (const [name, child] of Object.entries(properties)) {
			const childRule = asRecord$2(child);
			if (!childRule) throw new Error(`${path}.properties.${name} must be a JSON Schema object`);
			assertSchemaNode(childRule, `${path}.properties.${name}`);
		}
	}
	if (rule.required !== void 0 && (!Array.isArray(rule.required) || rule.required.some((name) => typeof name !== "string"))) throw new Error(`${path}.required must be an array of strings`);
	if (rule.additionalProperties !== void 0 && typeof rule.additionalProperties !== "boolean") throw new Error(`${path}.additionalProperties must be a boolean`);
	if (rule.items !== void 0) {
		const items = asRecord$2(rule.items);
		if (!items) throw new Error(`${path}.items must be a JSON Schema object`);
		assertSchemaNode(items, `${path}.items`);
	}
	const functionType = rule[FUNCTION_TYPE_KEYWORD];
	if (functionType !== void 0) {
		const label = `${path}.${FUNCTION_TYPE_KEYWORD}`;
		const signature = asRecord$2(functionType);
		if (!signature) throw new Error(`${label} must be an object with args and returns`);
		if (signature.args !== void 0 && !Array.isArray(signature.args)) throw new Error(`${label}.args must be an array of JSON Schema objects`);
		const parts = [...(signature.args ?? []).map((part, index) => [`args[${index}]`, part]), ...signature.returns === void 0 ? [] : [["returns", signature.returns]]];
		for (const [name, part] of parts) validateSchemaDefinition(part, `${label}.${name}`);
	}
	if (rule.enum !== void 0 && (!Array.isArray(rule.enum) || rule.enum.length === 0)) throw new Error(`${path}.enum must be a non-empty array`);
	for (const keyword of ["minimum", "maximum"]) if (rule[keyword] !== void 0 && (typeof rule[keyword] !== "number" || !Number.isFinite(rule[keyword]))) throw new Error(`${path}.${keyword} must be a finite number`);
	for (const keyword of [
		"minLength",
		"maxLength",
		"minItems",
		"maxItems"
	]) {
		const value = rule[keyword];
		if (value !== void 0 && (typeof value !== "number" || !Number.isInteger(value) || value < 0)) throw new Error(`${path}.${keyword} must be a non-negative integer`);
	}
	if (typeof rule.minimum === "number" && typeof rule.maximum === "number" && rule.minimum > rule.maximum) throw new Error(`${path}.minimum cannot exceed maximum`);
	if (typeof rule.minLength === "number" && typeof rule.maxLength === "number" && rule.minLength > rule.maxLength) throw new Error(`${path}.minLength cannot exceed maxLength`);
	if (typeof rule.minItems === "number" && typeof rule.maxItems === "number" && rule.minItems > rule.maxItems) throw new Error(`${path}.minItems cannot exceed maxItems`);
}
function matchesType(value, type) {
	switch (type) {
		case "object": return asRecord$2(value) !== null;
		case "array": return Array.isArray(value);
		case "string": return typeof value === "string";
		case "number": return typeof value === "number" && Number.isFinite(value);
		case "integer": return typeof value === "number" && Number.isInteger(value);
		case "boolean": return typeof value === "boolean";
		case "null": return value === null;
		default: return false;
	}
}
function deepEqual(left, right) {
	return JSON.stringify(left) === JSON.stringify(right);
}
function asRecord$2(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
}
var SCHEMA_PROPERTY_TYPES = [
	"object",
	"array",
	"string",
	"number",
	"integer",
	"boolean",
	"null"
];
var SCHEMA_ID_PATTERN = /^[a-z][a-z0-9.-]{0,127}$/u;
/** Complete Semantic Version, matching the named-data schemaRef contract. */
var SCHEMA_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*))*))?(?:\+([\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*))?$/u;
function schemaKey(reference) {
	return `${reference.id}@${reference.version}`;
}
function parseSchemaReference(rawId, rawVersion) {
	const id = String(rawId).trim();
	const version = String(rawVersion).trim();
	if (!SCHEMA_ID_PATTERN.test(id)) throw new StructuredDataError("INVALID_SCHEMA", `Schema id must match ${SCHEMA_ID_PATTERN.source}: ${id}`, { schemaId: id });
	if (!SCHEMA_VERSION_PATTERN.test(version)) throw new StructuredDataError("INVALID_SCHEMA", `Schema version must be a complete Semantic Version: ${version}`, {
		schemaId: id,
		schemaVersion: version
	});
	return {
		id,
		version
	};
}
/** Reads a Schema document from JSON text and refuses malformed schemas before they are stored. */
function parseSchemaDocument(text, reference) {
	let document;
	try {
		document = parseJson$1(text);
	} catch {
		throw new StructuredDataError("INVALID_SCHEMA", "Schema must be valid JSON.", {
			schemaId: reference.id,
			schemaVersion: reference.version
		});
	}
	return assertSchemaDocument(document, reference);
}
function assertSchemaDocument(document, reference) {
	try {
		validateSchemaDefinition(document, "schema");
	} catch (error) {
		throw new StructuredDataError("INVALID_SCHEMA", error instanceof Error ? error.message : String(error), {
			schemaId: reference.id,
			schemaVersion: reference.version
		});
	}
	return document;
}
function schemaEntry(reference, document) {
	return {
		reference,
		canonical: stringifyJson(document),
		document
	};
}
/**
* Checks a whole candidate value and reports the first failure with the schema identity, the data
* name, the failing path and the expectation. Callers validate the complete candidate before they
* replace a binding, so a rejected update leaves the previous value in place.
*/
function assertValueMatchesSchema(value, entry, dataName) {
	const [first] = validateAgainstSchema(value, entry.document);
	if (first === void 0) return;
	const { path, expected } = splitDiagnostic(first);
	throw new StructuredDataError("SCHEMA_VALIDATION_FAILED", `Structured data ${dataName} does not match schema ${schemaKey(entry.reference)}: ${first}`, {
		dataName,
		schemaId: entry.reference.id,
		schemaVersion: entry.reference.version,
		path,
		expected
	});
}
function beginSchemaDraft(reference, additionalProperties) {
	return {
		reference,
		additionalProperties,
		properties: /* @__PURE__ */ new Map(),
		required: /* @__PURE__ */ new Set()
	};
}
function addDraftProperty(draft, rawProperty, rawType, required) {
	const property = String(rawProperty).trim();
	if (property.length === 0) throw new StructuredDataError("INVALID_SCHEMA", "Property name cannot be empty.", {
		schemaId: draft.reference.id,
		schemaVersion: draft.reference.version
	});
	const type = String(rawType).trim();
	if (!SCHEMA_PROPERTY_TYPES.includes(type)) throw new StructuredDataError("INVALID_SCHEMA", `Property type must be one of ${SCHEMA_PROPERTY_TYPES.join(", ")}: ${type}`, {
		schemaId: draft.reference.id,
		schemaVersion: draft.reference.version,
		path: `$.${property}`,
		expected: SCHEMA_PROPERTY_TYPES.join(" or ")
	});
	draft.properties.set(property, type);
	if (required) draft.required.add(property);
	else draft.required.delete(property);
}
/**
* Converts a draft to the same canonical document a text definition of the same shape produces.
* Property order never matters: object keys are canonicalized and `required` is sorted.
*/
function draftToSchemaDocument(draft) {
	const properties = {};
	for (const [property, type] of draft.properties) properties[property] = { type };
	const document = {
		type: "object",
		properties,
		additionalProperties: draft.additionalProperties
	};
	if (draft.required.size > 0) document.required = [...draft.required].sort();
	return document;
}
function parseAdditionalProperties(raw, reference) {
	const value = String(raw).trim();
	if (value === "allow") return true;
	if (value === "reject") return false;
	throw new StructuredDataError("INVALID_SCHEMA", `Extra properties must be allow or reject: ${value}`, {
		schemaId: reference.id,
		schemaVersion: reference.version,
		expected: "allow or reject"
	});
}
function parseRequiredFlag(raw, reference) {
	const value = String(raw).trim();
	if (value === "required") return true;
	if (value === "optional") return false;
	throw new StructuredDataError("INVALID_SCHEMA", `Property requirement must be required or optional: ${value}`, {
		schemaId: reference.id,
		schemaVersion: reference.version,
		expected: "required or optional"
	});
}
var DIAGNOSTIC_PREDICATES = [
	" must be ",
	" must have ",
	" is required",
	" is not allowed"
];
/**
* Splits a shared-validator diagnostic into its path and expectation. The message text itself is
* kept verbatim so a failure reads the same here as it does for a named function argument.
*/
function splitDiagnostic(message) {
	const boundary = DIAGNOSTIC_PREDICATES.map((predicate) => message.indexOf(predicate)).filter((index) => index >= 0).sort((left, right) => left - right)[0];
	if (boundary === void 0) return {
		path: "$",
		expected: message
	};
	return {
		path: message.slice(0, boundary),
		expected: message.slice(boundary + 1).replace(/^(?:must be|must have|is) /u, "")
	};
}
/** An explicit one-way projection. It never prepares, commits or serializes source documents. */
function createDocumentSourceProjection({ documents, runtime, publish }) {
	let values = /* @__PURE__ */ new WeakMap();
	let disposed = false;
	let generation = 0;
	const clear = () => {
		values = /* @__PURE__ */ new WeakMap();
		generation++;
	};
	const stop = () => clear();
	const close = () => {
		if (disposed) return;
		disposed = true;
		clear();
		runtime?.off?.("PROJECT_STOP_ALL", stop);
		runtime?.off?.("RUNTIME_DISPOSED", stop);
		runtime?.off?.("PROJECT_LOADED", stop);
	};
	runtime?.on("PROJECT_STOP_ALL", stop);
	runtime?.on("RUNTIME_DISPOSED", stop);
	runtime?.on("PROJECT_LOADED", stop);
	return Object.freeze({
		project(target, name, reference) {
			if (disposed) throw new StructuredDataError("DATA_NOT_FOUND", "The source projection session has ended.");
			if (target === null || typeof target !== "object" && typeof target !== "function") throw new StructuredDataError("TYPE_MISMATCH", "A runtime target is required.");
			if (typeof name !== "string" || !name.trim()) throw new StructuredDataError("INVALID_NAME", "Structured data name cannot be empty.");
			const identity = Object.freeze({ ...reference });
			const metadata = documents.list().find((item) => item.reference.providerId === identity.providerId && item.reference.documentId === identity.documentId);
			if (!metadata) throw new StructuredDataError("DATA_NOT_FOUND", "The source document does not exist.");
			const format = metadata.format;
			if (format !== "json" && format !== "yaml") throw new StructuredDataError("TYPE_MISMATCH", "A source document must declare JSON or YAML format.");
			const current = generation;
			const adapter = documents.open(identity);
			let value;
			try {
				const captured = adapter.capture();
				value = format === "json" ? parseJsonDocument(captured.source) : parseYamlDocument(captured.source);
			} finally {
				adapter.dispose();
			}
			if (disposed || current !== generation) throw new StructuredDataError("DATA_NOT_FOUND", "The runtime session changed during source projection.");
			const candidate = freeze({
				reference: identity,
				filename: metadata.filename,
				format,
				value: cloneJson(value)
			});
			publish?.(target, name.trim(), cloneJson(value), format);
			let bindings = values.get(target);
			if (!bindings) {
				bindings = /* @__PURE__ */ new Map();
				values.set(target, bindings);
			}
			bindings.set(name.trim(), candidate);
			return candidate;
		},
		get(target, name) {
			return values.get(target)?.get(name.trim());
		},
		clearTarget(target) {
			values.delete(target);
			generation++;
		},
		clear,
		dispose: close
	});
}
function freeze(value) {
	if (value && typeof value === "object" && !Object.isFrozen(value)) {
		for (const child of Object.values(value)) freeze(child);
		Object.freeze(value);
	}
	return value;
}
/** The legacy runtime subset is identified explicitly; this is not a full JSON Schema engine. */
function createReadonlySchemaResolver(lookup) {
	const resolve = (reference) => {
		const exact = parseSchemaReference(reference.id, reference.version);
		const entry = lookup(exact);
		if (!entry || entry.reference.id !== exact.id || entry.reference.version !== exact.version) throw new StructuredDataError("SCHEMA_NOT_FOUND", `Schema does not exist: ${schemaKey(exact)}`, {
			schemaId: exact.id,
			schemaVersion: exact.version
		});
		return freeze(JSON.parse(JSON.stringify(entry)));
	};
	return Object.freeze({
		profile: "structured-subset",
		resolve,
		inline(reference) {
			const entry = resolve(reference);
			return Object.freeze({
				profile: "structured-subset",
				reference: entry.reference,
				document: entry.document
			});
		}
	});
}
/**
* How another extension passes structured data on without turning it into text. Values never change once they are
* stored, since an update puts a new one in their place, so both sides can keep the same object.
*/
var DATA_PORT = Symbol.for("@kubohiroya/turbowarp-structured-data/data/v1");
/** Offered by Named Values, which handles events. */
var EVENTS_PORT = Symbol.for("@kubohiroya/turbowarp-named-values/events/v1");
/** The name under which the blocks read the event that the running script handles. */
var EVENT_NAME = "@event";
/** Offers the port on the runtime; the returned function withdraws it. */
function offerData(runtime, port) {
	if (!runtime) return () => {};
	const holder = runtime;
	holder[DATA_PORT] = Object.freeze(port);
	return () => {
		if (holder[DATA_PORT] === port) delete holder[DATA_PORT];
	};
}
/** Looked up at each use, as the other extension can be loaded later. */
var eventOf = (runtime, thread) => runtime?.[EVENTS_PORT]?.eventOf(thread);
var documentTreeRegistrySymbol = /* @__PURE__ */ Symbol.for("@kubohiroya/turbowarp-document-data/document-tree-registry/v1");
var documentTreeErrorCodes = Object.freeze([
	"DOCUMENT_TREE_UNAVAILABLE",
	"DOCUMENT_NOT_FOUND",
	"INVALID_LOCATION",
	"LOCATION_NOT_FOUND",
	"DOCUMENT_LIMIT_EXCEEDED",
	"DOCUMENT_TREE_OPTIONS_INVALID",
	"DOCUMENT_TREE_PROVIDER_INVALID",
	"REGISTRY_SCOPE_INVALID",
	"REGISTRY_INCOMPATIBLE"
]);
var DocumentTreeError = class extends Error {
	constructor(code, message) {
		super(`${code}: ${message}`);
		this.name = "DocumentTreeError";
		this.code = code;
	}
};
var fail2 = (code, message) => {
	throw new DocumentTreeError(code, message);
};
var isLimit = (value) => Number.isSafeInteger(value) && value >= 0;
var captureOptions = (options) => {
	if (typeof options !== "object" || options === null) fail2("DOCUMENT_TREE_OPTIONS_INVALID", "Capture options are required.");
	const { location, positions = false, limits } = options;
	if (typeof location !== "string") fail2("INVALID_LOCATION", "A document location must be text.");
	if (typeof positions !== "boolean") fail2("DOCUMENT_TREE_OPTIONS_INVALID", "positions must be true or false.");
	if (typeof limits !== "object" || limits === null || !isLimit(limits.maxDepth) || !isLimit(limits.maxNodes)) fail2("DOCUMENT_TREE_OPTIONS_INVALID", "limits.maxDepth and limits.maxNodes must be non-negative integers.");
	return Object.freeze({
		location,
		positions,
		limits: Object.freeze({
			maxDepth: limits.maxDepth,
			maxNodes: limits.maxNodes
		})
	});
};
var captureResult = (result) => {
	if (typeof result !== "object" || result === null || result.kind !== "html" && result.kind !== "markdown" || typeof result.revision !== "string" || typeof result.root !== "object" || result.root === null || Array.isArray(result.root)) fail2("DOCUMENT_TREE_PROVIDER_INVALID", "The document tree provider returned an invalid capture.");
	return {
		kind: result.kind,
		revision: result.revision,
		root: result.root
	};
};
function createDocumentTreeRegistry() {
	const entries = [];
	return Object.freeze({
		apiVersion: 1,
		register(provider) {
			if (!provider || typeof provider.capture !== "function") fail2("DOCUMENT_TREE_PROVIDER_INVALID", "A document tree provider with capture() is required.");
			const entry = Object.freeze({ capture: provider.capture.bind(provider) });
			entries.push(entry);
			let registered = true;
			return () => {
				if (!registered) return;
				registered = false;
				const index = entries.indexOf(entry);
				if (index >= 0) entries.splice(index, 1);
			};
		},
		capture(target, name, options) {
			const normalized = captureOptions(options);
			const entry = entries.at(-1);
			if (!entry) fail2("DOCUMENT_TREE_UNAVAILABLE", "Document Data is not loaded with DOCUMENT_DATA_MVP enabled.");
			return captureResult(entry.capture(target, name, normalized));
		}
	});
}
function getDocumentTreeRegistry(scope) {
	if ((typeof scope !== "object" || scope === null) && typeof scope !== "function") fail2("REGISTRY_SCOPE_INVALID", "A runtime-local scope object is required.");
	const previous = Object.getOwnPropertyDescriptor(scope, documentTreeRegistrySymbol);
	if (previous) {
		if (!Object.hasOwn(previous, "value")) fail2("REGISTRY_SCOPE_INVALID", "The registry slot cannot be an accessor.");
		const registry2 = previous.value;
		if (registry2?.apiVersion !== 1 || typeof registry2.register !== "function" || typeof registry2.capture !== "function") fail2("REGISTRY_INCOMPATIBLE", "An incompatible document tree registry occupies this scope.");
		return registry2;
	}
	const registry = createDocumentTreeRegistry();
	Object.defineProperty(scope, documentTreeRegistrySymbol, {
		value: registry,
		enumerable: false,
		writable: false,
		configurable: true
	});
	return registry;
}
/** `POSITIONS` menu values; the saved value is the visible text. */
var DOCUMENT_TREE_POSITIONS = ["without positions", "with positions"];
/** The depth and value limits `parse JSON` applies. No text is parsed, so no byte limit applies. */
var DOCUMENT_TREE_LIMITS = Object.freeze({
	maxDepth: PARSE_LIMITS.maxDepth,
	maxNodes: PARSE_LIMITS.maxNodes
});
/**
* Document Data failures expressed with the existing structured-data codes. The caller-side
* `DOCUMENT_TREE_OPTIONS_INVALID` is deliberately absent: only a bug in this module could cause it,
* so it is rethrown unchanged instead of being shown as a user error.
*/
var ERROR_CODES = {
	DOCUMENT_TREE_UNAVAILABLE: "DATA_NOT_FOUND",
	DOCUMENT_NOT_FOUND: "DATA_NOT_FOUND",
	DOCUMENT_TREE_PROVIDER_INVALID: "DATA_NOT_FOUND",
	REGISTRY_SCOPE_INVALID: "DATA_NOT_FOUND",
	REGISTRY_INCOMPATIBLE: "DATA_NOT_FOUND",
	INVALID_LOCATION: "INVALID_PATH",
	LOCATION_NOT_FOUND: "PATH_NOT_FOUND",
	DOCUMENT_LIMIT_EXCEEDED: "PARSE_LIMIT_EXCEEDED"
};
function parseDocumentTreePositions(value) {
	if (value === DOCUMENT_TREE_POSITIONS[0]) return false;
	if (value === DOCUMENT_TREE_POSITIONS[1]) return true;
	throw new StructuredDataError("TYPE_MISMATCH", `POSITIONS must be "${DOCUMENT_TREE_POSITIONS[0]}" or "${DOCUMENT_TREE_POSITIONS[1]}".`);
}
/**
* Copies a Document Data subtree as a plain JSON value. The shared registry is looked up on every
* call, so it does not matter which extension loads first; when structured-data is first, this
* creates the empty registry that Document Data registers into later.
*/
function copyDocumentTree(request) {
	const details = {
		documentName: request.documentName,
		location: request.location
	};
	let root;
	try {
		root = getDocumentTreeRegistry(request.scope).capture(request.target, request.documentName, {
			location: request.location,
			positions: request.positions,
			limits: DOCUMENT_TREE_LIMITS
		}).root;
	} catch (error) {
		throw mapDocumentTreeError(error, details);
	}
	return ownCapturedJson(root, details);
}
/** Maps a Document Data error to a structured-data error; anything else is returned unchanged. */
function mapDocumentTreeError(error, details = {}) {
	const originalCode = documentTreeErrorCode(error);
	if (originalCode === void 0) return error;
	const code = ERROR_CODES[originalCode];
	if (code === void 0) return error;
	return new StructuredDataError(code, error.message, {
		...details,
		originalCode
	});
}
function documentTreeErrorCode(error) {
	if (typeof error !== "object" || error === null) return void 0;
	const { name, code } = error;
	return name === "DocumentTreeError" && documentTreeErrorCodes.includes(code) ? code : void 0;
}
/**
* The registry answers with whichever provider registered last, so the answer is rebuilt into plain
* arrays and objects this extension owns, within the same limits, before it can become a binding.
* Values are counted like the shared codec counts parsed JSON: each value once, the root at depth 0,
* depth checked first. A cycle therefore fails as too deep.
*/
function ownCapturedJson(root, details) {
	let count = 0;
	const copy = (value, depth) => {
		if (depth > DOCUMENT_TREE_LIMITS.maxDepth || ++count > DOCUMENT_TREE_LIMITS.maxNodes) throw new StructuredDataError("PARSE_LIMIT_EXCEEDED", `The copied tree exceeds depth ${DOCUMENT_TREE_LIMITS.maxDepth} or ${DOCUMENT_TREE_LIMITS.maxNodes} values.`, {
			...details,
			originalCode: "DOCUMENT_LIMIT_EXCEEDED"
		});
		if (value === null || typeof value === "string" || typeof value === "boolean") return value;
		if (typeof value === "number" && Number.isFinite(value)) return value;
		if (Array.isArray(value)) return Array.from(value, (item) => copy(item, depth + 1));
		if (typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copy(item, depth + 1)]));
		throw new StructuredDataError("DATA_NOT_FOUND", "The document tree provider returned a value that is not plain JSON.", {
			...details,
			originalCode: "DOCUMENT_TREE_PROVIDER_INVALID"
		});
	};
	return copy(root, 0);
}
var numberToken = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/u;
var invalidNumber = Object.freeze({
	kind: "invalid",
	code: "fixed-number-input-invalid"
});
/**
* Parse a NEW numeric draft according to NP-finite-new-input-v1.
* Never apply this to opening/no-op raw values or use it as an owner validator.
* Keep the validated token so negative zero, precision and exponent spelling survive.
*/
function parseFixedNumberInput(input) {
	if (typeof input === "number") {
		if (!Number.isFinite(input)) return invalidNumber;
		return Object.freeze({
			kind: "valid",
			token: Object.is(input, -0) ? "-0" : String(input),
			value: input
		});
	}
	if (typeof input !== "string") return invalidNumber;
	const token = input.trim();
	if (!numberToken.test(token)) return invalidNumber;
	const value = Number(token);
	return Number.isFinite(value) ? Object.freeze({
		kind: "valid",
		token,
		value
	}) : invalidNumber;
}
/** Registers at once, and again for each project until disposed. */
function startRegistration(scratch, runtime, definitions) {
	const { gui = {} } = scratch || {};
	const api = gui.blockEditors;
	if (!api || api.apiVersion !== 1 || typeof api.registerFixedInputEditor !== "function") return void 0;
	const events = runtime || {};
	const removers = [];
	let registered = false;
	let disposed = false;
	let between = false;
	const release = () => {
		registered = false;
		for (const remove of removers.splice(0).reverse()) remove();
	};
	const register = () => {
		if (disposed || registered) return;
		registered = true;
		try {
			for (const definition of definitions) {
				const remove = api.registerFixedInputEditor(definition);
				if (typeof remove !== "function") throw new TypeError("Invalid fixed input registration disposer.");
				removers.push(remove);
			}
		} catch (error) {
			release();
			throw error;
		}
	};
	const restore = () => {
		between = false;
		try {
			register();
		} catch (error) {
			console.error("Fixed input editors were not registered again:", error);
		}
	};
	const suspend = () => {
		between = true;
		release();
	};
	const dispose = () => {
		if (disposed) return;
		disposed = true;
		if (events.off) {
			events.off("RUNTIME_DISPOSED", suspend);
			events.off("PROJECT_LOADED", restore);
		}
		release();
	};
	try {
		register();
		if (events.on) {
			events.on("RUNTIME_DISPOSED", suspend);
			events.on("PROJECT_LOADED", restore);
		}
	} catch (error) {
		dispose();
		throw error;
	}
	return {
		register,
		betweenProjects: () => between,
		dispose
	};
}
/**
* Registers `definitions` again for each project, until disposed. An extension that does this itself
* must stop, or its editors are registered twice. Returns `undefined` without GUI support.
*/
function registerFixedInputDefinitions(scratch, runtime, definitions) {
	const registration = startRegistration(scratch, runtime, definitions);
	return registration && registration.dispose;
}
var block_definitions_default = {
	extensionName: "Structured Data",
	menus: { "documentTreePositions": {
		"acceptReporters": false,
		"items": ["without positions", "with positions"]
	} },
	blocks: [
		{
			"opcode": "parseJson",
			"blockType": "COMMAND",
			"text": "parse JSON [TEXT] as [NAME]",
			"description": "Parse JSON text into the target-local structured data namespace.",
			"arguments": {
				"TEXT": {
					"type": "STRING",
					"defaultValue": "{\"name\":\"TurboWarp\"}"
				},
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_JSON",
				"INVALID_NAME",
				"PARSE_LIMIT_EXCEEDED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.parseJson"
			}
		},
		{
			"opcode": "parseYaml",
			"blockType": "COMMAND",
			"text": "parse YAML [TEXT] as [NAME]",
			"description": "Parse safe YAML text into the target-local structured data namespace.",
			"arguments": {
				"TEXT": {
					"type": "STRING",
					"defaultValue": "name: TurboWarp"
				},
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_YAML",
				"INVALID_NAME",
				"PARSE_LIMIT_EXCEEDED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.parseYaml"
			}
		},
		{
			"opcode": "copyDocumentTree",
			"blockType": "COMMAND",
			"text": "copy document [DOCUMENT] at [LOCATION] [POSITIONS] as [NAME]",
			"description": "Copy a Document Data document, or the part at a location, into the target-local structured data namespace.",
			"arguments": {
				"DOCUMENT": {
					"type": "STRING",
					"defaultValue": "page"
				},
				"LOCATION": {
					"type": "STRING",
					"defaultValue": "$"
				},
				"POSITIONS": {
					"type": "STRING",
					"defaultValue": "without positions",
					"menu": "documentTreePositions"
				},
				"NAME": {
					"type": "STRING",
					"defaultValue": "tree"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"PARSE_LIMIT_EXCEEDED"
			],
			"server": { "supported": false }
		},
		{
			"opcode": "toJson",
			"blockType": "REPORTER",
			"text": "to JSON [NAME]",
			"description": "Render named structured data as canonical JSON.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "data"
			} },
			"resultType": "jsonText",
			"effect": "pure",
			"immutable": true,
			"errors": ["INVALID_NAME", "DATA_NOT_FOUND"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.toJson"
			}
		},
		{
			"opcode": "toYaml",
			"blockType": "REPORTER",
			"text": "to YAML [NAME]",
			"description": "Render named structured data as deterministic YAML.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "data"
			} },
			"resultType": "yamlText",
			"effect": "pure",
			"immutable": true,
			"errors": ["INVALID_NAME", "DATA_NOT_FOUND"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.toYaml"
			}
		},
		{
			"opcode": "hasStructuredData",
			"blockType": "BOOLEAN",
			"text": "structured data [NAME] exists?",
			"description": "Report whether the current target has named structured data.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "data"
			} },
			"resultType": "boolean",
			"effect": "pure",
			"immutable": true,
			"errors": ["INVALID_NAME"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.hasData"
			}
		},
		{
			"opcode": "deleteStructuredData",
			"blockType": "COMMAND",
			"text": "delete structured data [NAME]",
			"description": "Delete named structured data from the current target.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "data"
			} },
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": ["INVALID_NAME", "DATA_NOT_FOUND"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.deleteData"
			}
		},
		{
			"opcode": "getJsonAtPath",
			"blockType": "REPORTER",
			"text": "get JSON from [NAME] at path [PATH]",
			"description": "Return a named value at a path as JSON.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$.name",
					"normalizesTo": "pathSegments"
				}
			},
			"resultType": "jsonText",
			"effect": "pure",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.get"
			}
		},
		{
			"opcode": "getTextAtPath",
			"blockType": "REPORTER",
			"text": "text from [NAME] at path [PATH]",
			"description": "Return a string, number, or boolean at a path as text; strings have no JSON quotes.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$.name",
					"normalizesTo": "pathSegments"
				}
			},
			"resultType": "string",
			"effect": "pure",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.getText"
			}
		},
		{
			"opcode": "hasPath",
			"blockType": "BOOLEAN",
			"text": "structured data [NAME] has path [PATH]?",
			"description": "Report whether a path exists in named structured data.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$.name",
					"normalizesTo": "pathSegments"
				}
			},
			"resultType": "boolean",
			"effect": "pure",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"TYPE_MISMATCH"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.has"
			}
		},
		{
			"opcode": "typeAtPath",
			"blockType": "REPORTER",
			"text": "type of [NAME] at [PATH]",
			"description": "Report the JSON type. A missing path is an error.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$",
					"normalizesTo": "pathSegments"
				}
			},
			"resultType": "string",
			"effect": "pure",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.typeAtPath"
			}
		},
		{
			"opcode": "copyAtPath",
			"blockType": "COMMAND",
			"text": "copy [FROM] at [SOURCE] to [NAME] at [PATH]",
			"description": "Copy an independent snapshot using set semantics.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$",
					"normalizesTo": "pathSegments"
				},
				"FROM": {
					"type": "STRING",
					"defaultValue": "source"
				},
				"SOURCE": {
					"type": "STRING",
					"defaultValue": "$",
					"normalizesTo": "pathSegments"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE",
				"SCHEMA_VALIDATION_FAILED",
				"PARSE_LIMIT_EXCEEDED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.copyAtPath"
			}
		},
		{
			"opcode": "appendJson",
			"blockType": "COMMAND",
			"text": "append JSON [VALUE] to [NAME] at [PATH]",
			"description": "Append one JSON value to an array.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$",
					"normalizesTo": "pathSegments"
				},
				"VALUE": {
					"type": "STRING",
					"defaultValue": "1"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_JSON",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE",
				"SCHEMA_VALIDATION_FAILED",
				"PARSE_LIMIT_EXCEEDED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.appendJson"
			}
		},
		{
			"opcode": "insertJson",
			"blockType": "COMMAND",
			"text": "insert JSON [VALUE] at index [INDEX] in [NAME] at [PATH] (from 0)",
			"description": "Insert before a zero-based index, including the end.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$",
					"normalizesTo": "pathSegments"
				},
				"VALUE": {
					"type": "STRING",
					"defaultValue": "1"
				},
				"INDEX": {
					"type": "NUMBER",
					"defaultValue": 0
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_JSON",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE",
				"SCHEMA_VALIDATION_FAILED",
				"PARSE_LIMIT_EXCEEDED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.insertJson"
			}
		},
		{
			"opcode": "swapItems",
			"blockType": "COMMAND",
			"text": "swap indices [A] and [B] in [NAME] at [PATH] (from 0)",
			"description": "Swap two zero-based positions atomically.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$",
					"normalizesTo": "pathSegments"
				},
				"A": {
					"type": "NUMBER",
					"defaultValue": 0
				},
				"B": {
					"type": "NUMBER",
					"defaultValue": 1
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE",
				"SCHEMA_VALIDATION_FAILED",
				"PARSE_LIMIT_EXCEEDED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.swapItems"
			}
		},
		{
			"opcode": "setJsonAtPath",
			"blockType": "COMMAND",
			"text": "set [NAME] at path [PATH] to JSON [VALUE]",
			"description": "Immutably update a named value and replace its binding.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$.name",
					"normalizesTo": "pathSegments"
				},
				"VALUE": {
					"type": "STRING",
					"defaultValue": "\"Scratch\""
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_JSON",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE",
				"SCHEMA_VALIDATION_FAILED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.set"
			}
		},
		{
			"opcode": "deleteAtPath",
			"blockType": "COMMAND",
			"text": "delete path [PATH] from [NAME]",
			"description": "Immutably delete a path and replace its named binding.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$.name",
					"normalizesTo": "pathSegments"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE",
				"SCHEMA_VALIDATION_FAILED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.delete"
			}
		},
		{
			"opcode": "keysAtPath",
			"blockType": "REPORTER",
			"text": "keys in [NAME] at path [PATH]",
			"description": "Return sorted object keys as JSON.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$",
					"normalizesTo": "pathSegments"
				}
			},
			"resultType": "jsonText",
			"effect": "pure",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.keys"
			}
		},
		{
			"opcode": "lengthAtPath",
			"blockType": "REPORTER",
			"text": "length of array in [NAME] at path [PATH]",
			"description": "Return the array length.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$",
					"normalizesTo": "pathSegments"
				}
			},
			"resultType": "number",
			"effect": "pure",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.length"
			}
		},
		{
			"opcode": "forEachAtPath",
			"blockType": "LOOP",
			"text": "for each in [NAME] at path [PATH] max [MAX]",
			"description": "Iterate named data deterministically with a static maximum.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "$",
					"normalizesTo": "pathSegments"
				},
				"MAX": {
					"type": "NUMBER",
					"defaultValue": 100,
					"staticLiteral": true,
					"minimum": 1
				}
			},
			"resultType": "void",
			"effect": "control",
			"immutable": true,
			"errors": [
				"INVALID_NAME",
				"DATA_NOT_FOUND",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE",
				"ITERATION_LIMIT_EXCEEDED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.forEach"
			}
		},
		{
			"opcode": "currentKey",
			"blockType": "REPORTER",
			"text": "current key",
			"description": "Return the current object key or array index string.",
			"arguments": {},
			"resultType": "string",
			"effect": "control",
			"immutable": true,
			"errors": ["ITERATION_CONTEXT_REQUIRED"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.currentKey"
			}
		},
		{
			"opcode": "currentIndex",
			"blockType": "REPORTER",
			"text": "current index",
			"description": "Return the zero-based iteration number.",
			"arguments": {},
			"resultType": "number",
			"effect": "control",
			"immutable": true,
			"errors": ["ITERATION_CONTEXT_REQUIRED"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.currentIndex"
			}
		},
		{
			"opcode": "currentValueJson",
			"blockType": "REPORTER",
			"text": "current value JSON",
			"description": "Return the current iteration value as JSON.",
			"arguments": {},
			"resultType": "jsonText",
			"effect": "control",
			"immutable": true,
			"errors": ["ITERATION_CONTEXT_REQUIRED"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.currentValue"
			}
		},
		{
			"opcode": "currentJsonAtPath",
			"blockType": "REPORTER",
			"text": "current value at path [PATH]",
			"description": "Return the value at a path inside the current iteration value as JSON.",
			"arguments": { "PATH": {
				"type": "STRING",
				"defaultValue": "$",
				"normalizesTo": "pathSegments"
			} },
			"resultType": "jsonText",
			"effect": "control",
			"immutable": true,
			"errors": [
				"ITERATION_CONTEXT_REQUIRED",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.currentGet"
			}
		},
		{
			"opcode": "currentTextAtPath",
			"blockType": "REPORTER",
			"text": "current text at path [PATH]",
			"description": "Return a string, number, or boolean at a path inside the current iteration value as text.",
			"arguments": { "PATH": {
				"type": "STRING",
				"defaultValue": "$",
				"normalizesTo": "pathSegments"
			} },
			"resultType": "string",
			"effect": "control",
			"immutable": true,
			"errors": [
				"ITERATION_CONTEXT_REQUIRED",
				"INVALID_PATH",
				"PATH_NOT_FOUND",
				"TYPE_MISMATCH",
				"INDEX_OUT_OF_RANGE"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.currentGetText"
			}
		},
		{
			"opcode": "defineSchema",
			"blockType": "COMMAND",
			"text": "define schema [SCHEMA_ID] version [VERSION] from JSON [TEXT]",
			"description": "Register a reusable Schema document from JSON text under a stable id and version.",
			"arguments": {
				"SCHEMA_ID": {
					"type": "STRING",
					"defaultValue": "sensor.reading"
				},
				"VERSION": {
					"type": "STRING",
					"defaultValue": "1.0.0"
				},
				"TEXT": {
					"type": "STRING",
					"defaultValue": "{\"type\":\"object\",\"properties\":{\"name\":{\"type\":\"string\"}},\"required\":[\"name\"]}"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": ["INVALID_SCHEMA"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.defineSchema"
			}
		},
		{
			"opcode": "beginSchema",
			"blockType": "COMMAND",
			"text": "begin schema [SCHEMA_ID] version [VERSION] extra properties [EXTRA]",
			"description": "Start a visual Schema definition for an object, replacing any open draft.",
			"arguments": {
				"SCHEMA_ID": {
					"type": "STRING",
					"defaultValue": "sensor.reading"
				},
				"VERSION": {
					"type": "STRING",
					"defaultValue": "1.0.0"
				},
				"EXTRA": {
					"type": "STRING",
					"defaultValue": "reject"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": ["INVALID_SCHEMA"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.beginSchema"
			}
		},
		{
			"opcode": "addSchemaProperty",
			"blockType": "COMMAND",
			"text": "add property [PROPERTY] type [TYPE] [REQUIRED]",
			"description": "Add one property of the subset types to the open visual Schema draft.",
			"arguments": {
				"PROPERTY": {
					"type": "STRING",
					"defaultValue": "name"
				},
				"TYPE": {
					"type": "STRING",
					"defaultValue": "string"
				},
				"REQUIRED": {
					"type": "STRING",
					"defaultValue": "required"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": ["INVALID_SCHEMA"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.addSchemaProperty"
			}
		},
		{
			"opcode": "commitSchema",
			"blockType": "COMMAND",
			"text": "commit schema",
			"description": "Register the open visual draft as the same canonical Schema a text definition produces.",
			"arguments": {},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": ["INVALID_SCHEMA"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.commitSchema"
			}
		},
		{
			"opcode": "hasSchema",
			"blockType": "BOOLEAN",
			"text": "schema [SCHEMA_ID] version [VERSION] exists?",
			"description": "Report whether the current target has that Schema registered.",
			"arguments": {
				"SCHEMA_ID": {
					"type": "STRING",
					"defaultValue": "sensor.reading"
				},
				"VERSION": {
					"type": "STRING",
					"defaultValue": "1.0.0"
				}
			},
			"resultType": "boolean",
			"effect": "pure",
			"immutable": true,
			"errors": ["INVALID_SCHEMA"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.hasSchema"
			}
		},
		{
			"opcode": "deleteSchema",
			"blockType": "COMMAND",
			"text": "delete schema [SCHEMA_ID] version [VERSION]",
			"description": "Delete a registered Schema; bindings already validated against it keep their values.",
			"arguments": {
				"SCHEMA_ID": {
					"type": "STRING",
					"defaultValue": "sensor.reading"
				},
				"VERSION": {
					"type": "STRING",
					"defaultValue": "1.0.0"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": ["INVALID_SCHEMA", "SCHEMA_NOT_FOUND"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.deleteSchema"
			}
		},
		{
			"opcode": "parseJsonWithSchema",
			"blockType": "COMMAND",
			"text": "parse JSON [TEXT] as [NAME] with schema [SCHEMA_ID] version [VERSION]",
			"description": "Parse JSON text and bind it only when it matches the named Schema.",
			"arguments": {
				"TEXT": {
					"type": "STRING",
					"defaultValue": "{\"name\":\"TurboWarp\"}"
				},
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"SCHEMA_ID": {
					"type": "STRING",
					"defaultValue": "sensor.reading"
				},
				"VERSION": {
					"type": "STRING",
					"defaultValue": "1.0.0"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_JSON",
				"INVALID_NAME",
				"PARSE_LIMIT_EXCEEDED",
				"INVALID_SCHEMA",
				"SCHEMA_NOT_FOUND",
				"SCHEMA_VALIDATION_FAILED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.parseJsonWithSchema"
			}
		},
		{
			"opcode": "parseYamlWithSchema",
			"blockType": "COMMAND",
			"text": "parse YAML [TEXT] as [NAME] with schema [SCHEMA_ID] version [VERSION]",
			"description": "Parse safe YAML text and bind it only when it matches the named Schema.",
			"arguments": {
				"TEXT": {
					"type": "STRING",
					"defaultValue": "name: TurboWarp"
				},
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				},
				"SCHEMA_ID": {
					"type": "STRING",
					"defaultValue": "sensor.reading"
				},
				"VERSION": {
					"type": "STRING",
					"defaultValue": "1.0.0"
				}
			},
			"resultType": "void",
			"effect": "state",
			"immutable": true,
			"errors": [
				"INVALID_YAML",
				"INVALID_NAME",
				"PARSE_LIMIT_EXCEEDED",
				"INVALID_SCHEMA",
				"SCHEMA_NOT_FOUND",
				"SCHEMA_VALIDATION_FAILED"
			],
			"server": {
				"supported": true,
				"irOperation": "structuredData.parseYamlWithSchema"
			}
		},
		{
			"opcode": "schemaOf",
			"blockType": "REPORTER",
			"text": "schema of [NAME]",
			"description": "Return the schemaRef bound to named data as JSON, or an empty object when it has none.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "data"
			} },
			"resultType": "jsonText",
			"effect": "pure",
			"immutable": true,
			"errors": ["INVALID_NAME", "DATA_NOT_FOUND"],
			"server": {
				"supported": true,
				"irOperation": "structuredData.schemaOf"
			}
		},
		{
			"opcode": "lastError",
			"blockType": "REPORTER",
			"text": "last structured data error",
			"description": "Return why the most recent block of this extension failed, starting with a stable error code, or an empty string when it succeeded.",
			"arguments": {},
			"resultType": "string",
			"effect": "pure",
			"immutable": true,
			"errors": [],
			"server": { "supported": false }
		}
	]
};
/** The argument every block that can fail carries. Projects save it, so the name and values are fixed. */
var FAILURE_ARGUMENT = "ON_ERROR";
var FAILURE_MENU = "failureMode";
var FAILURE_MODES = ["continue", "stop"];
var failureModeText = {
	continue: "if it fails, continue",
	stop: "if it fails, stop this script"
};
/** Japanese by English text. Chosen by the extension, which registers no shared messages. */
var failureJapanese = {
	[failureModeText.continue]: "失敗しても続行する",
	[failureModeText.stop]: "失敗したら止める",
	"When it fails": "失敗したとき",
	"Structured Data: a block failed": "構造化データ：ブロックが失敗しました",
	Close: "閉じる"
};
/** `last structured data error` reports failures and cannot fail itself. */
var canFail = (opcode) => opcode !== "lastError";
/**
* These blocks open the source editor, which writes text inputs only, and a block has one editor.
* Their setting is chosen on the block itself.
*/
var SOURCE_EDITOR_OPCODES = /* @__PURE__ */ new Set([
	"parseJson",
	"parseYaml",
	"setJsonAtPath"
]);
/** Blocks saved before the setting existed have no value, and continue. */
var failureModeOf = (value) => value === "stop" ? "stop" : "continue";
function describeFailure(error, args) {
	const known = error instanceof StructuredDataError;
	const code = known ? error.code : "UNKNOWN";
	const message = known ? error.message : `${code}: ${error instanceof Error ? error.message : String(error)}`;
	const name = (known ? error.details.dataName : void 0) ?? args.NAME;
	const path = (known ? error.details.path : void 0) ?? args.PATH;
	const where = [...name === void 0 ? [] : [`name: ${brief(name)}`], ...path === void 0 ? [] : [`path: ${brief(path)}`]];
	return {
		code,
		message,
		text: where.length === 0 ? message : `${message} (${where.join(", ")})`
	};
}
var brief = (value) => {
	const text = String(value);
	return text.length > 80 ? `${text.slice(0, 80)}…` : text;
};
/**
* Gives blocks saved before the setting existed the value the palette would, because an editor form
* opens only when the block and the VM hold the same fields. Each sprite is checked once.
*/
function addMissingFailureModes(targets, opcodes, checked) {
	for (const target of targets) {
		const { isOriginal, blocks } = target;
		if (isOriginal === false || checked.has(target)) continue;
		checked.add(target);
		for (const block of Object.values(blocks?._blocks ?? {})) {
			if (!opcodes.has(block.opcode) || block.fields?.["ON_ERROR"]) continue;
			block.fields = {
				...block.fields,
				[FAILURE_ARGUMENT]: {
					name: FAILURE_ARGUMENT,
					value: "continue"
				}
			};
		}
	}
}
var HIDE_DEFAULT_EXTENSION = `${extensionConfig.id}_hide_default_failure_mode`;
/**
* Keeps the setting off a block while it has its default, since the block's form edits it, and shows
* it once it says "stop". Returns false when this Blockly cannot do that; the setting then stays visible.
*/
function registerHideDefault(blockly) {
	const extensions = blockly?.Extensions;
	if (typeof extensions?.register !== "function") return false;
	if (extensions.ALL_ && HIDE_DEFAULT_EXTENSION in extensions.ALL_) return true;
	extensions.register(HIDE_DEFAULT_EXTENSION, function() {
		const update = () => {
			const field = this.getField(FAILURE_ARGUMENT);
			field?.setVisible(field.getValue() !== "continue");
		};
		update();
		const render = this.render;
		if (typeof render !== "function") return;
		this.render = (...args) => {
			update();
			return render.apply(this, args);
		};
	});
	return true;
}
var block_editor_fixed_inputs_schema_default = {
	$schema: "https://json-schema.org/draft/2020-12/schema",
	$id: "https://kubohiroya.github.io/turbowarp-structured-data/schemas/block-editor-fixed-inputs.schema.json",
	$defs: {
		"forEachAtPath": {
			"type": "object",
			"properties": { "MAX": {
				"type": "integer",
				"minimum": 1,
				"maximum": 9007199254740991
			} },
			"required": ["MAX"],
			"additionalProperties": true
		},
		"failureMode": {
			"type": "object",
			"properties": { "ON_ERROR": {
				"type": "string",
				"enum": ["continue", "stop"]
			} },
			"additionalProperties": true
		}
	}
};
var source$1 = {
	repository: "turbowarp-structured-data",
	path: "schemas/block-editor-fixed-inputs.schema.json",
	symbol: "#/$defs/forEachAtPath/properties/MAX"
};
/** The on-disk owner Schema is canonical; this is its single-field projection. */
var fixedInputSchemaBundle = {
	identity: {
		ownerId: "turbowarp-structured-data",
		contractId: "forEachAtPath.MAX",
		revision: "fixed-inputs-v2",
		variantId: "default"
	},
	dialect: "2020-12",
	root: {
		retrievalUri: "https://kubohiroya.github.io/turbowarp-structured-data/schemas/forEachAtPath-MAX.schema.json",
		document: block_editor_fixed_inputs_schema_default.$defs.forEachAtPath.properties.MAX,
		artifact: {
			role: "canonical-schema",
			source: source$1
		}
	},
	resources: [],
	provenance: {
		canonicalSources: [source$1, {
			repository: "turbowarp-structured-data",
			path: "src/core.ts",
			symbol: "iterationEntries"
		}],
		generatedFiles: [{
			repository: "turbowarp-structured-data",
			path: "docs/schemas/block-editor-fixed-inputs.schema.json"
		}],
		referenceSchemas: [],
		generationSources: [{
			repository: "turbowarp-structured-data",
			path: "scripts/generate-fixed-input-docs.mjs"
		}]
	}
};
var failureSource = {
	...source$1,
	symbol: "#/$defs/failureMode/properties/ON_ERROR"
};
/** What a block does when it fails. Shared by every block that can fail. */
var failureModeSchemaBundle = {
	...fixedInputSchemaBundle,
	identity: {
		ownerId: "turbowarp-structured-data",
		contractId: "failureMode.ON_ERROR",
		revision: "fixed-inputs-v1",
		variantId: "default"
	},
	root: {
		retrievalUri: "https://kubohiroya.github.io/turbowarp-structured-data/schemas/failureMode-ON_ERROR.schema.json",
		document: block_editor_fixed_inputs_schema_default.$defs.failureMode.properties.ON_ERROR,
		artifact: {
			role: "canonical-schema",
			source: failureSource
		}
	},
	provenance: {
		...fixedInputSchemaBundle.provenance,
		canonicalSources: [failureSource, {
			repository: "turbowarp-structured-data",
			path: "src/failure-mode.ts",
			symbol: "FAILURE_MODES"
		}]
	}
};
var maximumBinding = {
	argument: "MAX",
	schemaBundle: fixedInputSchemaBundle,
	control: {
		kind: "number",
		label: "MAX"
	},
	read(value) {
		if (typeof value !== "string" && typeof value !== "number") throw new TypeError("Expected a literal maximum.");
		if (typeof value === "string" && value.trim() === "") throw new TypeError("Blank maximum stays readonly.");
		const number = Number(value);
		if (!Number.isFinite(number)) throw new TypeError("Maximum must be finite.");
		return number;
	},
	encode(value) {
		const parsed = parseFixedNumberInput(value);
		if (parsed.kind !== "valid") throw new TypeError("Expected a finite numeric token.");
		return parsed.token;
	},
	validateCandidate(value) {
		const parsed = parseFixedNumberInput(value);
		return parsed.kind === "valid" && Number.isSafeInteger(parsed.value) && parsed.value >= 1 ? [] : [{
			path: "/inputs/MAX",
			message: "Maximum must be an integer of 1 or more."
		}];
	}
};
/** Labels follow the editor's language; the saved values do not. */
var failureModeBinding = (translate) => ({
	argument: FAILURE_ARGUMENT,
	schemaBundle: failureModeSchemaBundle,
	control: {
		kind: "enum",
		label: translate("When it fails"),
		choices: FAILURE_MODES.map((value) => ({
			value,
			label: translate(failureModeText[value])
		}))
	},
	read(value) {
		if (typeof value !== "string") throw new TypeError("Expected a failure mode.");
		return value;
	},
	encode(value) {
		if (!isFailureMode(value)) throw new TypeError("Unsupported failure mode.");
		return value;
	},
	validateCandidate: (value) => isFailureMode(value) ? [] : [{
		path: `/inputs/${FAILURE_ARGUMENT}`,
		message: "Unsupported failure mode."
	}]
});
var isFailureMode = (value) => FAILURE_MODES.includes(value);
var validationContext = () => ({
	consumerId: extensionConfig.id,
	nowMs: Date.now(),
	settings: null
});
function createFixedInputEditorDefinitions(translate = (text) => text) {
	const failureMode = failureModeBinding(translate);
	return [{
		apiVersion: 1,
		extensionId: extensionConfig.id,
		editorId: "forEachAtPath-fixed-inputs",
		opcodes: [`${extensionConfig.id}_forEachAtPath`],
		contractId: "turbowarp-structured-data:forEachAtPath.MAX",
		contractRevision: "fixed-inputs-v3",
		bindings: [maximumBinding, failureMode],
		validationContext
	}, {
		apiVersion: 1,
		extensionId: extensionConfig.id,
		editorId: "failure-mode-fixed-inputs",
		opcodes: block_definitions_default.blocks.map(({ opcode }) => opcode).filter((opcode) => canFail(opcode) && opcode !== "forEachAtPath" && !SOURCE_EDITOR_OPCODES.has(opcode)).map((opcode) => `${extensionConfig.id}_${opcode}`),
		contractId: "turbowarp-structured-data:failureMode",
		contractRevision: "fixed-inputs-v1",
		bindings: [failureMode],
		validationContext
	}];
}
createFixedInputEditorDefinitions();
/** Registers the editors again for each project, until the returned owner dispose is called. */
function registerFixedInputEditors(scratch, definitions, runtimeOverride) {
	const runtime = runtimeOverride ?? scratch?.vm?.runtime;
	return (definitions.length ? registerFixedInputDefinitions(scratch, runtime, definitions) : void 0) ?? (() => {});
}
function sourceBinding(argument, bundle, read, check = read, format = "json", uiSchema) {
	return {
		argument,
		variants: [{
			variantId: "default",
			format,
			schemaBundle: bundle,
			...uiSchema ? { uiSchema } : {}
		}],
		decode(source) {
			return {
				source,
				format,
				variantId: "default",
				data: read(source)
			};
		},
		validateSource(source, context) {
			try {
				read(source);
			} catch {
				return {
					source,
					result: {
						kind: "invalid",
						diagnostics: [{ code: "source-decode-invalid" }]
					}
				};
			}
			try {
				const descriptors = Object.getOwnPropertyDescriptors(context);
				if (typeof descriptors.consumerId?.value !== "string" || typeof descriptors.nowMs?.value !== "number" || !Number.isFinite(descriptors.nowMs.value) || !descriptors.settings || !("value" in descriptors.settings)) return {
					source,
					result: {
						kind: "execution-error",
						diagnostics: [{ code: "owner-context-invalid" }]
					}
				};
			} catch {
				return {
					source,
					result: {
						kind: "execution-error",
						diagnostics: [{ code: "owner-context-invalid" }]
					}
				};
			}
			try {
				check(source);
			} catch {
				return {
					source,
					result: {
						kind: "invalid",
						diagnostics: [{ code: "source-owner-invalid" }]
					}
				};
			}
			return {
				source,
				result: {
					kind: "valid",
					diagnostics: []
				}
			};
		}
	};
}
/**
* The optional capability keeps legacy hosts and the startup flag safely inactive.
* Every project load disposes the runtime, which releases the registrations, but the extension
* stays loaded for the next project, so they are registered again once that project has loaded.
* Only the returned owner dispose is final.
*/
function registerSourceEditors(scratch, definitions) {
	const host = scratch;
	const api = host.gui?.blockEditors;
	if (api?.apiVersion !== 1 || typeof api.registerSourceEditor !== "function") return () => {};
	const runtime = host.vm?.runtime;
	const removers = [];
	let active = true;
	let released = false;
	const release = () => {
		for (const remove of removers.splice(0).reverse()) remove();
	};
	const register = () => {
		try {
			for (const definition of definitions) removers.push(api.registerSourceEditor.call(api, definition));
		} catch (error) {
			release();
			throw error;
		}
	};
	const releaseForProjectLoad = () => {
		if (!active || released) return;
		released = true;
		release();
	};
	const restoreAfterProjectLoad = () => {
		if (!active || !released) return;
		try {
			register();
			released = false;
		} catch (error) {
			console.error("Source editors were not registered again:", error);
		}
	};
	const dispose = () => {
		if (!active) return;
		active = false;
		runtime?.off?.("RUNTIME_DISPOSED", releaseForProjectLoad);
		runtime?.off?.("PROJECT_LOADED", restoreAfterProjectLoad);
		release();
	};
	try {
		register();
		runtime?.on?.("RUNTIME_DISPOSED", releaseForProjectLoad);
		runtime?.on?.("PROJECT_LOADED", restoreAfterProjectLoad);
	} catch (error) {
		dispose();
		throw error;
	}
	return dispose;
}
var source = {
	repository: "https://github.com/kubohiroya/turbowarp-extension-data-editor",
	path: "src/json-value.ts",
	symbol: "jsonValueSchema"
};
var jsonValueSchemaBundle = Object.freeze({
	identity: {
		ownerId: "@kubohiroya/turbowarp-extension-data-editor",
		contractId: "json-value",
		revision: "1",
		variantId: "json-value"
	},
	dialect: "2020-12",
	root: {
		retrievalUri: "https://kubohiroya.github.io/turbowarp-extension-data-editor/schemas/json-value",
		document: true,
		artifact: {
			role: "canonical-schema",
			source
		}
	},
	resources: [],
	provenance: {
		canonicalSources: [source],
		generatedFiles: [],
		referenceSchemas: [],
		generationSources: []
	}
});
var sourceEditorDefinitions = [
	{
		editorId: "json-document-source",
		opcodes: ["parseJson"],
		bindings: [sourceBinding("TEXT", jsonValueSchemaBundle, parseJsonDocument)]
	},
	{
		editorId: "yaml-document-source",
		opcodes: ["parseYaml"],
		bindings: [sourceBinding("TEXT", jsonValueSchemaBundle, parseYamlDocument, parseYamlDocument, "yaml")]
	},
	{
		editorId: "json-path-value-source",
		opcodes: ["setJsonAtPath"],
		bindings: [sourceBinding("VALUE", jsonValueSchemaBundle, parseJson$1)]
	}
].map(({ editorId, opcodes, bindings }) => ({
	apiVersion: 1,
	extensionId: extensionConfig.id,
	editorId,
	opcodes: opcodes.map((opcode) => `${extensionConfig.id}_${opcode}`),
	bindings,
	validationContext: () => ({
		consumerId: extensionConfig.id,
		nowMs: Date.now(),
		settings: null
	})
}));
var NAMED_DATA_REGISTRY_SYMBOL_KEY = "@kubohiroya/turbowarp-named-data/registry";
var NAMED_DATA_REGISTRY_SYMBOL = Symbol.for(NAMED_DATA_REGISTRY_SYMBOL_KEY);
var NAMED_DATA_NAMESPACE_PATTERN = /^[a-z][a-z0-9.-]{0,63}$/u;
function isNamedDataNamespace(value) {
	return typeof value === "string" && NAMED_DATA_NAMESPACE_PATTERN.test(value);
}
var NAMED_DATA_KINDS = [
	"structured",
	"document",
	"binary",
	"asset"
];
var NAMED_DATA_SCOPES = ["target", "project"];
var NAMED_DATA_REPRESENTATIONS = [
	"json",
	"yaml",
	"html",
	"markdown",
	"raw"
];
var NAMED_DATA_SCHEMA_ID_PATTERN = /^[a-z][a-z0-9.-]{0,127}$/u;
var NAMED_DATA_SCHEMA_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/u;
var NAMED_DATA_ERROR_CODES = [
	"NAMED_DATA_INVALID_REF",
	"NAMED_DATA_INVALID_REGISTRY",
	"NAMED_DATA_PROVIDER_CONFLICT",
	"NAMED_DATA_PROVIDER_NOT_FOUND",
	"NAMED_DATA_NOT_FOUND",
	"NAMED_DATA_KIND_MISMATCH",
	"NAMED_DATA_SCOPE_MISMATCH",
	"NAMED_DATA_SCHEMA_NOT_FOUND",
	"NAMED_DATA_SCHEMA_VERSION_MISMATCH",
	"NAMED_DATA_SCHEMA_UNRESOLVED",
	"NAMED_DATA_REPRESENTATION_UNSUPPORTED",
	"NAMED_DATA_INVALID_METADATA",
	"NAMED_DATA_BODY_TOO_LARGE",
	"NAMED_DATA_ABORTED",
	"NAMED_DATA_PROVIDER_RELEASED"
];
/** Native byte forms retained by each provider kind; this does not enable conversion. */
var NAMED_DATA_NATIVE_REPRESENTATIONS = Object.freeze({
	structured: Object.freeze(["json", "yaml"]),
	document: Object.freeze([
		"html",
		"markdown",
		"yaml",
		"json"
	]),
	binary: Object.freeze(["raw"]),
	asset: Object.freeze(["raw"])
});
var NamedDataError = class extends Error {
	constructor(code, message, options) {
		super(`${code}: ${message}`, options);
		this.code = code;
		this.name = "NamedDataError";
	}
};
var LIFECYCLE_SYMBOL = Symbol.for("@kubohiroya/turbowarp-named-data/lifecycle");
var errorCodes = new Set(NAMED_DATA_ERROR_CODES);
var NamedDataRegistry = class {
	constructor() {
		this.providers = /* @__PURE__ */ new Map();
		this.handles = /* @__PURE__ */ new Set();
		this.candidates = /* @__PURE__ */ new WeakMap();
	}
	listObservationCandidates(scope, context) {
		throwIfAborted(context.signal);
		const owner = scope === "target" ? context.target : context.project;
		if (!owner || !NAMED_DATA_SCOPES.includes(scope)) throw new NamedDataError("NAMED_DATA_SCOPE_MISMATCH", "Observation requires a matching scope.");
		const result = [];
		for (const entry of this.providers.values()) {
			const { provider } = entry;
			if (!provider.listObservationCandidates) continue;
			const names = /* @__PURE__ */ new Set();
			for (const item of provider.listObservationCandidates(scope, context)) {
				const { reference, revision, observable } = item;
				const { namespace, kind, name, scope: declared } = reference;
				if (namespace !== provider.namespace || kind !== provider.kind || declared !== scope || !revision || typeof revision !== "string" || typeof observable !== "boolean" || names.has(name)) throw invalidMetadata();
				const schemaRef = snapshotSchemaRef(reference.schemaRef);
				const ref = Object.freeze({
					namespace,
					kind,
					name,
					scope,
					...schemaRef && { schemaRef }
				});
				validateReferenceShape(ref, "raw");
				names.add(name);
				const candidate = Object.freeze({
					reference: ref,
					revision,
					observable
				});
				this.candidates.set(candidate, {
					owner,
					entry
				});
				result.push(candidate);
			}
		}
		throwIfAborted(context.signal);
		return Object.freeze(result);
	}
	isObservationCurrent(candidate, context) {
		const issued = this.candidates.get(candidate);
		if (!issued || context.signal?.aborted) return false;
		const { scope, namespace, kind, name, schemaRef } = candidate.reference;
		if (issued.owner !== (scope === "target" ? context.target : context.project) || this.providers.get(providerKey(namespace, kind)) !== issued.entry) return false;
		return issued.entry.provider.listObservationCandidates?.(scope, context).some((item) => item.reference.scope === scope && item.reference.namespace === namespace && item.reference.kind === kind && item.reference.name === name && item.revision === candidate.revision && item.observable === candidate.observable && sameSchemaRef(schemaRef, item.reference.schemaRef)) ?? false;
	}
	registerProvider(provider, options = {}) {
		requireNamespace(provider.namespace);
		if (!NAMED_DATA_KINDS.includes(provider.kind)) throw new NamedDataError("NAMED_DATA_INVALID_REF", `Unknown provider kind: ${provider.kind}`);
		const key = providerKey(provider.namespace, provider.kind);
		if (this.providers.has(key)) throw new NamedDataError("NAMED_DATA_PROVIDER_CONFLICT", `Provider is already registered: ${provider.namespace}/${provider.kind}`);
		const entry = {
			provider,
			lifetime: options.lifetime ?? "session"
		};
		this.providers.set(key, entry);
		let active = true;
		return {
			namespace: provider.namespace,
			kind: provider.kind,
			unregister: async () => {
				if (!active) return;
				active = false;
				if (this.providers.get(key) === entry) {
					this.providers.delete(key);
					await this.releaseHandlesForProvider(provider.namespace, provider.kind);
					await provider.release("shutdown");
				}
			}
		};
	}
	canResolve(reference, representation) {
		try {
			validateReferenceShape(reference, representation);
			return (this.providers.get(providerKey(reference.namespace, reference.kind))?.provider)?.canResolve(reference, representation) ?? false;
		} catch {
			return false;
		}
	}
	async stat(reference, representation, context = {}) {
		const provider = this.resolveProvider(reference, representation, context);
		throwIfAborted(context.signal);
		try {
			const metadata = snapshotMetadata(await provider.stat(reference, representation, context));
			throwIfAborted(context.signal);
			validateMetadata(metadata, reference, representation);
			return metadata;
		} catch (error) {
			throw normalizeProviderError(error);
		}
	}
	async openBody(reference, representation, context = {}) {
		const provider = this.resolveProvider(reference, representation, context);
		throwIfAborted(context.signal);
		let opened;
		let metadata;
		try {
			opened = await provider.openBody(reference, representation, context);
			metadata = snapshotMetadata(opened);
			validateMetadata(metadata, reference, representation);
			if (!(opened.body instanceof Uint8Array) && !(opened.body instanceof ReadableStream)) throw new NamedDataError("NAMED_DATA_INVALID_METADATA", "Provider returned an invalid body.");
		} catch (error) {
			throw normalizeProviderError(error);
		}
		if (context.signal?.aborted) {
			await opened.release("abort");
			throw abortedError();
		}
		let released = false;
		let abortListener;
		const tracked = {
			namespace: reference.namespace,
			kind: reference.kind,
			release: async (reason = "complete") => {
				if (released) return;
				released = true;
				if (abortListener && context.signal) context.signal.removeEventListener("abort", abortListener);
				this.handles.delete(tracked);
				await opened.release(reason);
			}
		};
		this.handles.add(tracked);
		if (context.signal) {
			abortListener = () => {
				Promise.resolve(tracked.release("abort")).catch(() => void 0);
			};
			context.signal.addEventListener("abort", abortListener, { once: true });
			if (context.signal.aborted) {
				await tracked.release("abort");
				throw abortedError();
			}
		}
		return Object.freeze({
			...metadata,
			body: opened.body,
			release: tracked.release
		});
	}
	async clearSession() {
		this.candidates = /* @__PURE__ */ new WeakMap();
		const handles = [...this.handles];
		this.handles.clear();
		await Promise.allSettled(handles.map((handle) => handle.release("shutdown")));
		const sessionEntries = [...this.providers.entries()].filter(([, entry]) => entry.lifetime === "session");
		for (const [namespace] of sessionEntries) this.providers.delete(namespace);
		await Promise.allSettled(sessionEntries.map(([, entry]) => entry.provider.release("shutdown")));
		await Promise.allSettled([...this.providers.values()].map((entry) => entry.provider.clearSession?.()));
	}
	resolveProvider(reference, representation, context) {
		validateReference(reference, representation, context);
		const provider = this.providers.get(providerKey(reference.namespace, reference.kind))?.provider;
		if (!provider) {
			const hasNamespace = [...this.providers.values()].some((entry) => entry.provider.namespace === reference.namespace);
			throw new NamedDataError(hasNamespace ? "NAMED_DATA_KIND_MISMATCH" : "NAMED_DATA_PROVIDER_NOT_FOUND", hasNamespace ? `No provider for kind ${reference.kind} is registered in namespace ${reference.namespace}.` : `No provider can resolve namespace: ${reference.namespace}`);
		}
		if (!provider.canResolve(reference, representation)) throw new NamedDataError("NAMED_DATA_REPRESENTATION_UNSUPPORTED", `Provider ${reference.namespace} does not support representation: ${representation}`);
		return provider;
	}
	async releaseHandlesForProvider(namespace, kind) {
		const handles = [...this.handles].filter((handle) => handle.namespace === namespace && handle.kind === kind);
		await Promise.allSettled(handles.map((handle) => handle.release("shutdown")));
	}
};
function installNamedDataRegistry(runtime) {
	const host = runtime;
	const existing = host[NAMED_DATA_REGISTRY_SYMBOL];
	if (existing !== void 0) return requireCompatibleRegistry(existing);
	const registry = new NamedDataRegistry();
	Object.defineProperty(host, NAMED_DATA_REGISTRY_SYMBOL, {
		configurable: true,
		enumerable: false,
		writable: false,
		value: registry
	});
	return registry;
}
function bindNamedDataRegistryLifecycle(runtime, registry) {
	const host = runtime;
	const existing = host[LIFECYCLE_SYMBOL];
	if (existing !== void 0) {
		if (!isLifecycleBinding(existing) || existing.registry !== registry) throw new NamedDataError("NAMED_DATA_INVALID_REGISTRY", "Runtime already has a lifecycle binding for a different registry.");
		existing.references += 1;
		return lifecycleUnbind(runtime, host, existing);
	}
	const listener = () => {
		registry.clearSession();
	};
	runtime.on("PROJECT_STOP_ALL", listener);
	const binding = {
		registry,
		listener,
		references: 1
	};
	Object.defineProperty(host, LIFECYCLE_SYMBOL, {
		configurable: true,
		enumerable: false,
		writable: false,
		value: binding
	});
	return lifecycleUnbind(runtime, host, binding);
}
function isLifecycleBinding(value) {
	if (typeof value !== "object" || value === null) return false;
	const candidate = value;
	return isCompatibleRegistry(candidate.registry) && typeof candidate.listener === "function" && Number.isSafeInteger(candidate.references) && (candidate.references ?? -1) >= 0;
}
function lifecycleUnbind(runtime, host, binding) {
	let active = true;
	return () => {
		if (!active || host[LIFECYCLE_SYMBOL] !== binding) return;
		active = false;
		binding.references -= 1;
		if (binding.references > 0) return;
		if (runtime.off) {
			runtime.off("PROJECT_STOP_ALL", binding.listener);
			delete host[LIFECYCLE_SYMBOL];
		}
	};
}
function requireCompatibleRegistry(value) {
	if (isCompatibleRegistry(value)) return value;
	throw new NamedDataError("NAMED_DATA_INVALID_REGISTRY", `Runtime slot ${NAMED_DATA_REGISTRY_SYMBOL_KEY} contains an invalid registry.`);
}
function isCompatibleRegistry(value) {
	if (typeof value !== "object" || value === null) return false;
	try {
		const candidate = value;
		return typeof candidate.registerProvider === "function" && typeof candidate.canResolve === "function" && typeof candidate.stat === "function" && typeof candidate.openBody === "function" && typeof candidate.clearSession === "function";
	} catch {
		return false;
	}
}
function validateReference(reference, representation, context) {
	validateReferenceShape(reference, representation);
	if (reference.scope === "target" && context.target === void 0) throw new NamedDataError("NAMED_DATA_SCOPE_MISMATCH", "Target scope requires target context.");
	if (reference.scope === "project" && context.project === void 0) throw new NamedDataError("NAMED_DATA_SCOPE_MISMATCH", "Project scope requires project context.");
	throwIfAborted(context.signal);
}
function validateReferenceShape(reference, representation) {
	if (!reference || typeof reference !== "object") throw invalidReference();
	requireNamespace(reference.namespace);
	if (typeof reference.name !== "string" || reference.name.length === 0 || reference.name.length > 256 || containsControlCharacter(reference.name) || !NAMED_DATA_KINDS.includes(reference.kind) || !NAMED_DATA_SCOPES.includes(reference.scope) || !NAMED_DATA_REPRESENTATIONS.includes(representation)) throw invalidReference();
	if (reference.schemaRef !== void 0) validateSchemaRef(reference.kind, reference.schemaRef);
}
function validateMetadata(metadata, reference, representation) {
	if (metadata.representation !== representation || !isNativeRepresentation(metadata.reference.kind, metadata.nativeRepresentation) || metadata.reference.namespace !== reference.namespace || metadata.reference.name !== reference.name || metadata.reference.kind !== reference.kind || metadata.reference.scope !== reference.scope || typeof metadata.mediaType !== "string" || metadata.mediaType.length === 0 || typeof metadata.revision !== "string" || metadata.revision.length === 0 || typeof metadata.replayable !== "boolean" || metadata.byteLength !== void 0 && (!Number.isSafeInteger(metadata.byteLength) || metadata.byteLength < 0) || metadata.digest !== void 0 && !/^sha256-[A-Za-z0-9_-]+$/u.test(metadata.digest)) throw invalidMetadata();
	const expectedSchema = reference.schemaRef;
	const actualSchema = metadata.schemaRef;
	if (actualSchema !== void 0) validateSchemaRef(metadata.reference.kind, actualSchema, "NAMED_DATA_INVALID_METADATA");
	if (metadata.reference.schemaRef !== void 0) validateSchemaRef(metadata.reference.kind, metadata.reference.schemaRef, "NAMED_DATA_INVALID_METADATA");
	if (!sameSchemaRef(expectedSchema, actualSchema) || !sameSchemaRef(expectedSchema, metadata.reference.schemaRef)) throw new NamedDataError("NAMED_DATA_SCHEMA_VERSION_MISMATCH", "Provider schemaRef does not match the requested reference.");
}
/**
* Copies provider metadata once so validation and consumers observe the same frozen identity.
* Fields are read exactly once; payload bodies are never part of the snapshot.
*/
function snapshotMetadata(metadata) {
	if (typeof metadata !== "object" || metadata === null) throw invalidMetadata();
	const source = metadata.reference;
	if (typeof source !== "object" || source === null) throw invalidMetadata();
	const { namespace, name, kind, scope, schemaRef: referenceSchemaRef } = source;
	const { nativeRepresentation, representation, mediaType, byteLength, digest, revision, replayable, schemaRef } = metadata;
	const reference = snapshotSchemaRef(referenceSchemaRef);
	const resolved = snapshotSchemaRef(schemaRef);
	return Object.freeze({
		reference: Object.freeze({
			namespace,
			name,
			kind,
			scope,
			...reference === void 0 ? {} : { schemaRef: reference }
		}),
		nativeRepresentation,
		representation,
		mediaType,
		...byteLength === void 0 ? {} : { byteLength },
		...digest === void 0 ? {} : { digest },
		revision,
		replayable,
		...resolved === void 0 ? {} : { schemaRef: resolved }
	});
}
function snapshotSchemaRef(schemaRef) {
	if (schemaRef === void 0) return void 0;
	if (typeof schemaRef !== "object" || schemaRef === null || Object.keys(schemaRef).some((key) => key !== "id" && key !== "version")) throw invalidSchemaRef("NAMED_DATA_INVALID_METADATA");
	const { id, version } = schemaRef;
	if (typeof id !== "string" || typeof version !== "string") throw invalidSchemaRef("NAMED_DATA_INVALID_METADATA");
	return Object.freeze({
		id,
		version
	});
}
function validateSchemaRef(kind, schemaRef, errorCode = "NAMED_DATA_INVALID_REF") {
	if (kind !== "structured" || typeof schemaRef !== "object" || schemaRef === null || !NAMED_DATA_SCHEMA_ID_PATTERN.test(String(schemaRef.id ?? "")) || !NAMED_DATA_SCHEMA_VERSION_PATTERN.test(String(schemaRef.version ?? "")) || Object.keys(schemaRef).some((key) => key !== "id" && key !== "version")) throw invalidSchemaRef(errorCode);
}
function invalidSchemaRef(errorCode) {
	return new NamedDataError(errorCode, "Invalid schemaRef; schema references require a structured value, stable id, and full SemVer version.");
}
function invalidMetadata() {
	return new NamedDataError("NAMED_DATA_INVALID_METADATA", "Provider returned invalid metadata.");
}
function sameSchemaRef(left, right) {
	return left === void 0 ? right === void 0 : right !== void 0 && left.id === right.id && left.version === right.version;
}
function isNativeRepresentation(kind, representation) {
	return NAMED_DATA_NATIVE_REPRESENTATIONS[kind].includes(representation);
}
function requireNamespace(namespace) {
	if (!isNamedDataNamespace(namespace)) throw invalidReference("Invalid namespace.");
}
function providerKey(namespace, kind) {
	return `${namespace}\0${kind}`;
}
function containsControlCharacter(value) {
	return [...value].some((character) => {
		const code = character.codePointAt(0) ?? 0;
		return code <= 31 || code === 127;
	});
}
function invalidReference(message = "Invalid named-data reference.") {
	return new NamedDataError("NAMED_DATA_INVALID_REF", message);
}
function throwIfAborted(signal) {
	if (signal?.aborted) throw abortedError();
}
function abortedError() {
	return new NamedDataError("NAMED_DATA_ABORTED", "Named-data operation was aborted.");
}
function normalizeProviderError(error) {
	if (error instanceof NamedDataError) return error;
	if (error instanceof Error && "code" in error && typeof error.code === "string" && errorCodes.has(error.code)) return new NamedDataError(error.code, error.message, { cause: error });
	return new NamedDataError("NAMED_DATA_PROVIDER_RELEASED", "Provider operation failed.", { cause: error });
}
function configuredFlag(name) {
	const value = globalThis.__TW_NAMED_DATA_FEATURE_FLAGS__?.[name];
	return value === true || value === "true";
}
Object.freeze({
	NAMED_DATA_REGISTRY_MVP: configuredFlag("NAMED_DATA_REGISTRY_MVP"),
	NAMED_DATA_SCHEMA_REF: configuredFlag("NAMED_DATA_SCHEMA_REF")
});
var MAX_LINES = 5;
var STACK = "turbowarp-plus-failure-notices";
/** Extensions share this element by its ID, so that notices shown together do not cover each other. */
function noticeStack(document) {
	const existing = document.getElementById(STACK);
	if (existing) return existing;
	const stack = document.createElement("div");
	stack.id = STACK;
	stack.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:10000;display:flex;flex-direction:column;gap:8px;pointer-events:none";
	document.body.append(stack);
	return stack;
}
/**
* A small notice over the editor. It holds plain text only, never takes the focus, and lets clicks
* outside it through.
*/
function createFailureNotice(document, labels) {
	const seen = /* @__PURE__ */ new Set();
	let root = null;
	let list = null;
	const hide = () => {
		root?.remove();
		root = list = null;
	};
	const open = () => {
		root = document.createElement("div");
		root.setAttribute("role", "status");
		root.dataset.structuredDataFailures = "";
		root.style.cssText = "position:relative;pointer-events:auto;box-sizing:border-box;max-width:min(480px,calc(100vw - 32px));padding:10px 40px 10px 14px;border-radius:8px;border:1px solid #d9822b;background:#fff8ee;color:#3d2a12;font:13px/1.5 sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.25);overflow-wrap:anywhere";
		const title = document.createElement("strong");
		title.textContent = labels.title;
		list = document.createElement("ul");
		list.style.cssText = "margin:4px 0 0;padding-left:18px";
		const close = document.createElement("button");
		close.type = "button";
		close.title = labels.close;
		close.setAttribute("aria-label", labels.close);
		close.style.cssText = "position:absolute;top:6px;right:6px;width:28px;height:28px;padding:6px;border:0;background:none;color:inherit;cursor:pointer";
		const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		icon.setAttribute("viewBox", "0 0 16 16");
		icon.setAttribute("aria-hidden", "true");
		const cross = document.createElementNS("http://www.w3.org/2000/svg", "path");
		cross.setAttribute("d", "M3 3l10 10M13 3L3 13");
		cross.setAttribute("stroke", "currentColor");
		cross.setAttribute("stroke-width", "2");
		cross.setAttribute("stroke-linecap", "round");
		icon.append(cross);
		close.append(icon);
		close.addEventListener("click", hide);
		root.append(title, list, close);
		noticeStack(document).append(root);
		return list;
	};
	return {
		show(key, text) {
			if (seen.has(key)) return false;
			seen.add(key);
			const lines = list ?? open();
			const line = document.createElement("li");
			line.textContent = text;
			lines.append(line);
			while (lines.children.length > MAX_LINES) lines.firstElementChild?.remove();
			return true;
		},
		clear() {
			seen.clear();
			hide();
		}
	};
}
var STRUCTURED_DATA_NAMESPACE = "structured";
var STRUCTURED_BODY_MAX_BYTES = 262144;
var StructuredDataNamedDataProvider = class {
	constructor(store, maxBodyBytes = STRUCTURED_BODY_MAX_BYTES, schemaRefEnabled = isNamedDataSchemaRefEnabled()) {
		this.store = store;
		this.maxBodyBytes = maxBodyBytes;
		this.schemaRefEnabled = schemaRefEnabled;
		this.namespace = STRUCTURED_DATA_NAMESPACE;
		this.kind = "structured";
		this.openBodies = /* @__PURE__ */ new Set();
		this.released = false;
	}
	listObservationCandidates(scope, context) {
		if (this.released || scope !== "target" || !context.target || context.signal?.aborted) return [];
		return this.store.listObservationCandidates?.(context.target) ?? [];
	}
	canResolve(reference, representation) {
		return reference.namespace === this.namespace && reference.kind === this.kind && reference.scope === "target" && (representation === "json" || representation === "yaml");
	}
	stat(reference, representation, context) {
		const resolved = this.resolve(reference, representation, context);
		return this.metadata(reference, resolved.nativeRepresentation, representation, resolved.bytes.byteLength, resolved.revision, resolved.schemaRef);
	}
	openBody(reference, representation, context) {
		const resolved = this.resolve(reference, representation, context);
		const handle = Symbol("structured-body");
		this.openBodies.add(handle);
		let released = false;
		return {
			...this.metadata(reference, resolved.nativeRepresentation, representation, resolved.bytes.byteLength, resolved.revision, resolved.schemaRef),
			body: resolved.bytes,
			release: () => {
				if (released) return;
				released = true;
				this.openBodies.delete(handle);
			}
		};
	}
	release() {
		this.released = true;
		this.openBodies.clear();
	}
	clearSession() {
		this.openBodies.clear();
	}
	resolve(reference, representation, context) {
		if (this.released) throw new NamedDataError("NAMED_DATA_PROVIDER_RELEASED", "The structured provider was released.");
		this.validateReference(reference, context);
		this.throwIfAborted(context.signal);
		const binding = this.store.get(context.target, reference.name);
		if (!binding) throw new NamedDataError("NAMED_DATA_NOT_FOUND", `Structured data does not exist: ${reference.name}`);
		const requestedSchemaRef = reference.schemaRef;
		if (requestedSchemaRef !== void 0 && !this.schemaRefEnabled) throw new NamedDataError("NAMED_DATA_SCHEMA_UNRESOLVED", "Schema reference resolution is disabled.");
		if (requestedSchemaRef !== void 0 && (binding.schemaRef?.id !== requestedSchemaRef.id || binding.schemaRef?.version !== requestedSchemaRef.version)) throw new NamedDataError("NAMED_DATA_SCHEMA_VERSION_MISMATCH", "Binding schemaRef does not match the requested reference.");
		const text = this.render(binding.value, representation);
		const bytes = new TextEncoder().encode(text);
		if (bytes.byteLength > this.maxBodyBytes) throw new NamedDataError("NAMED_DATA_BODY_TOO_LARGE", `Encoded body is ${bytes.byteLength} bytes; maximum is ${this.maxBodyBytes}.`);
		this.throwIfAborted(context.signal);
		return {
			bytes,
			revision: binding.revision,
			nativeRepresentation: binding.nativeRepresentation,
			...requestedSchemaRef === void 0 ? {} : { schemaRef: binding.schemaRef }
		};
	}
	validateReference(reference, context) {
		if (reference.namespace !== this.namespace || reference.name.trim().length === 0) throw new NamedDataError("NAMED_DATA_INVALID_REF", "Invalid structured data reference.");
		if (reference.kind !== this.kind) throw new NamedDataError("NAMED_DATA_KIND_MISMATCH", `Expected ${this.kind}, received ${reference.kind}.`);
		if (reference.scope !== "target" || !context.target) throw new NamedDataError("NAMED_DATA_SCOPE_MISMATCH", "Structured data currently requires a target scope and target context.");
	}
	render(value, representation) {
		if (representation === "json") return renderJsonDocument(value);
		if (representation === "yaml") return renderYamlDocument(value);
		throw new NamedDataError("NAMED_DATA_REPRESENTATION_UNSUPPORTED", `Structured data cannot be rendered as ${representation}.`);
	}
	metadata(reference, nativeRepresentation, representation, byteLength, revision, schemaRef) {
		return {
			reference: { ...reference },
			nativeRepresentation,
			representation,
			mediaType: representation === "json" ? "application/json; charset=utf-8" : "application/yaml; charset=utf-8",
			byteLength,
			revision: String(revision),
			replayable: true,
			...schemaRef === void 0 ? {} : { schemaRef }
		};
	}
	throwIfAborted(signal) {
		if (signal?.aborted) throw new NamedDataError("NAMED_DATA_ABORTED", "Body resolution was aborted.");
	}
};
/** The Japanese label of every block, by opcode. The argument names are the ones saved in projects. */
/**
* The Japanese labels, by opcode. They are chosen here rather than registered with
* `Scratch.translate.setup`, which replaces every registered message: extensions bundled into one
* share that function, and would erase each other's labels.
*/
var japanese = {
	parseJson: "JSON [TEXT] を [NAME] として読み込む",
	parseYaml: "YAML [TEXT] を [NAME] として読み込む",
	copyDocumentTree: "文書 [DOCUMENT] の [LOCATION] を [NAME] にコピーする（[POSITIONS]）",
	toJson: "[NAME] の JSON 表記",
	toYaml: "[NAME] の YAML 表記",
	hasStructuredData: "データ [NAME] がある",
	deleteStructuredData: "データ [NAME] を削除する",
	getJsonAtPath: "[NAME] の [PATH] の JSON",
	getTextAtPath: "[NAME] の [PATH] の文字列",
	hasPath: "[NAME] に [PATH] がある",
	typeAtPath: "[NAME] の [PATH] の型",
	copyAtPath: "[FROM] の [SOURCE] を [NAME] の [PATH] にコピーする",
	appendJson: "[NAME] の [PATH] の末尾に JSON [VALUE] を追加する",
	insertJson: "[NAME] の [PATH] の [INDEX] 番目に JSON [VALUE] を挿入する（0から）",
	swapItems: "[NAME] の [PATH] の [A] 番目と [B] 番目を交換する（0から）",
	setJsonAtPath: "[NAME] の [PATH] を JSON [VALUE] にする",
	deleteAtPath: "[NAME] の [PATH] を削除する",
	keysAtPath: "[NAME] の [PATH] のキー一覧",
	lengthAtPath: "[NAME] の [PATH] の配列の長さ",
	forEachAtPath: "[NAME] の [PATH] の項目ごとに繰り返す（最大 [MAX] 件）",
	currentKey: "現在のキー",
	currentIndex: "現在の番号（0から）",
	currentValueJson: "現在の項目の JSON",
	currentJsonAtPath: "現在の項目の [PATH] の JSON",
	currentTextAtPath: "現在の項目の [PATH] の文字列",
	defineSchema: "Schema [SCHEMA_ID] 版 [VERSION] を JSON [TEXT] で定義する",
	beginSchema: "Schema [SCHEMA_ID] 版 [VERSION] の定義を始める（定義外のプロパティ [EXTRA]）",
	addSchemaProperty: "プロパティ [PROPERTY] 型 [TYPE] [REQUIRED] を定義に追加する",
	commitSchema: "Schema の定義を登録する",
	hasSchema: "Schema [SCHEMA_ID] 版 [VERSION] がある",
	deleteSchema: "Schema [SCHEMA_ID] 版 [VERSION] を削除する",
	parseJsonWithSchema: "JSON [TEXT] を Schema [SCHEMA_ID] 版 [VERSION] で検証して [NAME] として読み込む",
	parseYamlWithSchema: "YAML [TEXT] を Schema [SCHEMA_ID] 版 [VERSION] で検証して [NAME] として読み込む",
	schemaOf: "[NAME] の Schema",
	lastError: "直前の構造化データのエラー"
};
/** Whether the editor shows Japanese. Read on every call, because the language can change. */
function isJapanese(translate) {
	return /^ja(?:-|$)/iu.test(translate.language ?? "");
}
var blockDefinitions = block_definitions_default.blocks;
var menuDefinitions = block_definitions_default.menus;
var FAILURE_OPCODES = new Set(blockDefinitions.filter(({ opcode }) => canFail(opcode)).map(({ opcode }) => `${extensionConfig.id}_${opcode}`));
/** Blocks that only appear while the startup-fixed schema flag is on. */
var SCHEMA_OPCODES = /* @__PURE__ */ new Set([
	"defineSchema",
	"beginSchema",
	"addSchemaProperty",
	"commitSchema",
	"hasSchema",
	"deleteSchema",
	"parseJsonWithSchema",
	"parseYamlWithSchema",
	"schemaOf"
]);
/** Blocks that only appear while the startup-fixed document tree flag is on. */
var DOCUMENT_TREE_OPCODES = /* @__PURE__ */ new Set(["copyDocumentTree"]);
/** Blocks run through a method of this name, so the opcode's own method keeps throwing for API callers. */
var blockMethod = (opcode) => `runBlock_${opcode}`;
var StructuredDataExtension = class {
	observe(target, scope, sink) {
		if (this.disposed || !this.enabled) throw new StructuredDataError("DATA_NOT_FOUND", "Observation unavailable.");
		return this.observations.connect(target, scope, sink);
	}
	listObservationCandidates(target) {
		if (this.disposed || !this.enabled) return [];
		const candidates = [];
		for (const [name, { revision, schemaRef }] of this.registries.get(target) ?? []) {
			const reference = Object.freeze({
				namespace: STRUCTURED_DATA_NAMESPACE,
				kind: "structured",
				scope: "target",
				name,
				...schemaRef && { schemaRef: Object.freeze({
					id: schemaRef.id,
					version: schemaRef.version
				}) }
			});
			candidates.push(Object.freeze({
				reference,
				revision: `${this.observationEpoch}/${revision}`,
				observable: true
			}));
		}
		return Object.freeze(candidates);
	}
	constructor(scratch, enabled = isStructuredDataMvpEnabled(), namedDataEnabled = isNamedDataRegistryMvpEnabled(), schemaEnabled = isStructuredSchemaEnabled(), documentSourceEnabled = isStructuredDocumentSourceEnabled(), documentTreeEnabled = isStructuredDocumentTreeEnabled()) {
		this.scratch = scratch;
		this.schemaEnabled = schemaEnabled;
		this.documentSourceEnabled = documentSourceEnabled;
		this.documentTreeEnabled = documentTreeEnabled;
		this.lastFailure = "";
		this.hidesDefaultFailureMode = false;
		this.failureModesChecked = /* @__PURE__ */ new WeakSet();
		this.disposed = false;
		this.sourceProjections = /* @__PURE__ */ new Set();
		this.registries = /* @__PURE__ */ new WeakMap();
		this.schemaRegistries = /* @__PURE__ */ new WeakMap();
		this.schemaDrafts = /* @__PURE__ */ new WeakMap();
		this.iterationStacks = /* @__PURE__ */ new WeakMap();
		this.observations = new Observations((target) => this.registries.get(target));
		this.observationEpoch = 0;
		this.nextRevision = 1;
		this.enabled = enabled;
		if (enabled) this.observations.install(this);
		for (const block of blockDefinitions) this.installBlock(block);
		this.unregisterSourceEditors = registerSourceEditors(this.scratch, enabled ? sourceEditorDefinitions : []);
		const runtime = this.scratch.vm?.runtime;
		const onDispose = () => this.clearRuntimeState();
		const onStop = () => this.clearRuntimeState();
		const onStart = () => this.clearFailures();
		const onLoad = () => {
			onStop();
			if (!enabled) return;
			this.clearFailures();
			this.addMissingFailureModes();
		};
		const onChange = () => this.addMissingFailureModes();
		this.releaseRuntimeListeners = () => {
			runtime?.off?.("RUNTIME_DISPOSED", onDispose);
			runtime?.off?.("PROJECT_STOP_ALL", onStop);
			runtime?.off?.("PROJECT_LOADED", onLoad);
			runtime?.off?.("PROJECT_START", onStart);
			runtime?.off?.("PROJECT_CHANGED", onChange);
		};
		let unregisterFixed = () => {};
		try {
			unregisterFixed = registerFixedInputEditors(this.scratch, enabled ? createFixedInputEditorDefinitions((text) => this.failureText(text)) : []);
			this.unregisterFixedInputEditors = unregisterFixed;
			if (namedDataEnabled) {
				this.namedDataProvider = new StructuredDataNamedDataProvider({
					listObservationCandidates: (target) => this.listObservationCandidates(target),
					get: (target, name) => this.registries.get(target)?.get(name)
				});
				if (runtime) {
					this.namedDataRegistry = installNamedDataRegistry(runtime);
					this.namedDataRegistration = this.namedDataRegistry.registerProvider(this.namedDataProvider, { lifetime: "persistent" });
					this.unbindNamedDataRegistryLifecycle = bindNamedDataRegistryLifecycle(runtime, this.namedDataRegistry);
				}
			}
			runtime?.on?.("RUNTIME_DISPOSED", onDispose);
			runtime?.on?.("PROJECT_LOADED", onLoad);
			if (enabled) {
				runtime?.on?.("PROJECT_START", onStart);
				runtime?.on?.("PROJECT_CHANGED", onChange);
			}
			runtime?.on?.("PROJECT_STOP_ALL", onStop);
		} catch (error) {
			this.releaseRuntimeListeners();
			unregisterFixed();
			this.unregisterSourceEditors();
			this.unbindNamedDataRegistryLifecycle?.();
			this.namedDataRegistration?.unregister().catch(() => {});
			throw error;
		}
		if (enabled) {
			this.withdrawData = offerData(runtime, {
				read: (target, name) => this.registryFor(target).get(name)?.value,
				write: (target, name, value) => {
					checkSize(value);
					this.setBinding(target, this.name(name), value, "json");
				}
			});
			this.addMissingFailureModes();
			this.connectEditor();
		}
	}
	/** Runs once the editor has its Blockly. Nothing here is needed to run a project. */
	connectEditor() {
		this.scratch.gui?.getBlockly?.().then((blockly) => {
			if (this.disposed) return;
			if (typeof document !== "undefined") this.notice = createFailureNotice(document, {
				title: this.failureText("Structured Data: a block failed"),
				close: this.failureText("Close")
			});
			const editors = this.scratch.gui?.blockEditors;
			if (editors?.apiVersion !== 1 || typeof editors.registerFixedInputEditor !== "function") return;
			this.hidesDefaultFailureMode = registerHideDefault(blockly);
			if (!this.hidesDefaultFailureMode) return;
			this.scratch.vm?.extensionManager?.refreshBlocks?.(extensionConfig.id)?.catch(() => void 0);
		}).catch(() => void 0);
	}
	failureText(text) {
		const { translate } = this.scratch;
		if (!translate) return text;
		return (isJapanese(translate) ? failureJapanese[text] : void 0) ?? translate(text);
	}
	addMissingFailureModes() {
		addMissingFailureModes(this.scratch.vm?.runtime?.targets ?? [], FAILURE_OPCODES, this.failureModesChecked);
	}
	clearFailures() {
		this.lastFailure = "";
		this.notice?.clear();
	}
	installBlock({ opcode, blockType }) {
		const methods = this;
		methods[blockMethod(opcode)] = (args, util) => {
			if (!canFail(opcode)) return methods[opcode](args, util);
			const monitored = util.thread.updateMonitor === true;
			const resumed = opcode === "forEachAtPath" && Boolean(util.stackFrame["structuredDataLoopState"]);
			try {
				const result = methods[opcode](args, util);
				if (!monitored && !resumed) this.lastFailure = "";
				return result;
			} catch (error) {
				if (!monitored) this.reportFailure(error, args, util);
				return blockType === "BOOLEAN" ? false : blockType === "REPORTER" ? "" : void 0;
			}
		};
	}
	reportFailure(error, args, util) {
		const failure = describeFailure(error, args);
		this.lastFailure = failure.text;
		const runtime = this.scratch.vm?.runtime;
		const blockId = runningBlockId(util.thread);
		if (failureModeOf(args["ON_ERROR"]) === "stop") runtime?.sequencer?.retireThread(util.thread);
		if (!this.notice) return;
		const sprite = util.target.getName?.();
		const isNew = this.notice.show(`${blockId ?? ""}/${failure.code}`, sprite ? `${sprite}: ${failure.text}` : failure.text);
		if (!blockId || !(isNew || util.thread.stackClick)) return;
		try {
			runtime?.visualReport?.(util.target, blockId, failure.text);
		} catch {}
	}
	/** Explicitly project preserved source into this extension's transient target bindings. */
	createSourceProjection(documents) {
		if (this.disposed || !this.enabled || !this.documentSourceEnabled) throw new StructuredDataError("DATA_NOT_FOUND", "Structured data is unavailable.");
		const projection = createDocumentSourceProjection({
			documents,
			publish: (target, name, value, format) => this.store(target, name, value, format)
		});
		this.sourceProjections.add(projection);
		return projection;
	}
	getSchemaResolver(target) {
		this.requireSchemaSupport();
		return createReadonlySchemaResolver((reference) => this.disposed ? void 0 : this.schemaRegistries.get(target)?.get(schemaKey(reference)));
	}
	getNamedDataProvider() {
		return this.namedDataProvider;
	}
	getNamedDataRegistry() {
		return this.namedDataRegistry;
	}
	async dispose() {
		if (this.disposed) return;
		this.disposed = true;
		this.observations.clear();
		for (const projection of this.sourceProjections) projection.dispose();
		this.sourceProjections.clear();
		this.releaseRuntimeListeners();
		this.withdrawData?.();
		this.unregisterFixedInputEditors();
		this.unregisterSourceEditors();
		this.clearFailures();
		await this.namedDataRegistration?.unregister();
		this.unbindNamedDataRegistryLifecycle?.();
	}
	getInfo() {
		const visible = this.enabled ? blockDefinitions.filter((block) => (this.schemaEnabled || !SCHEMA_OPCODES.has(block.opcode)) && (this.documentTreeEnabled || !DOCUMENT_TREE_OPCODES.has(block.opcode))) : [];
		const menuIds = new Set(visible.flatMap((block) => Object.values(block.arguments).flatMap((argument) => argument.menu ?? [])));
		const failureMenu = {
			acceptReporters: false,
			items: FAILURE_MODES.map((value) => ({
				text: this.failureText(failureModeText[value]),
				value
			}))
		};
		return {
			id: extensionConfig.id,
			name: this.scratch.translate(block_definitions_default.extensionName),
			docsURI: extensionConfig.docsURI,
			blockIconURI: extensionConfig.blockIconURI,
			blocks: visible.map((block) => this.toScratchBlock(block)),
			menus: {
				...Object.fromEntries([...menuIds].map((id) => {
					const menu = menuDefinitions[id];
					if (!menu) throw new Error(`Unknown menu: ${id}`);
					return [id, {
						acceptReporters: menu.acceptReporters,
						items: [...menu.items]
					}];
				})),
				...visible.length === 0 ? {} : { [FAILURE_MENU]: failureMenu }
			}
		};
	}
	parseJson(args, util) {
		this.store(util.target, args.NAME, parseJsonDocument(this.scratch.Cast.toString(args.TEXT)), "json");
	}
	parseYaml(args, util) {
		this.store(util.target, args.NAME, parseYamlDocument(this.scratch.Cast.toString(args.TEXT)), "yaml");
	}
	/**
	* Copies a Document Data subtree into a named value exactly as `parse JSON` binds one: the same
	* target-local name, replacement, stop-time clearing, and a schema the old value carried is dropped.
	* Every check and the copy finish before the binding changes, so a failure keeps the old value.
	*/
	copyDocumentTree(args, util) {
		this.requireDocumentTreeSupport();
		const name = this.name(args.NAME);
		const documentName = this.scratch.Cast.toString(args.DOCUMENT).trim();
		if (documentName.length === 0) throw new StructuredDataError("INVALID_NAME", "Document name cannot be empty.");
		const value = copyDocumentTree({
			scope: this.scratch.vm,
			target: util.target,
			documentName,
			location: this.scratch.Cast.toString(args.LOCATION),
			positions: parseDocumentTreePositions(this.scratch.Cast.toString(args.POSITIONS))
		});
		this.setBinding(util.target, name, value, "json");
	}
	toJson(args, util) {
		return renderJsonDocument(this.requireData(util, args.NAME));
	}
	toYaml(args, util) {
		return renderYamlDocument(this.requireData(util, args.NAME));
	}
	hasStructuredData(args, util) {
		const name = this.name(args.NAME);
		return name === "@event" ? this.eventOf(util.thread) !== void 0 : this.registryFor(util.target).has(name);
	}
	deleteStructuredData(args, util) {
		const registry = this.registryFor(util.target);
		const name = this.name(args.NAME);
		this.refuseEvent(name);
		if (!registry.delete(name)) this.dataNotFound(name);
	}
	getJsonAtPath(args, util) {
		return stringifyJson(getAtPath(this.requireData(util, args.NAME), this.path(args.PATH)));
	}
	getTextAtPath(args, util) {
		return scalarToText(getAtPath(this.requireData(util, args.NAME), this.path(args.PATH)));
	}
	hasPath(args, util) {
		return hasAtPath(this.requireData(util, args.NAME), this.path(args.PATH));
	}
	typeAtPath(args, util) {
		const value = getAtPath(this.requireData(util, args.NAME), this.path(args.PATH));
		return value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
	}
	copyAtPath(args, util) {
		const source = getAtPath(this.requireData(util, args.FROM), this.path(args.SOURCE));
		const name = this.name(args.NAME);
		const root = this.requireDataByName(util, name);
		this.commitEdit(util.target, name, setAtPath(root, this.path(args.PATH), source));
	}
	appendJson(args, util) {
		this.edit(args, util, {
			kind: "append",
			value: parseJsonDocument(this.scratch.Cast.toString(args.VALUE))
		});
	}
	insertJson(args, util) {
		this.edit(args, util, {
			kind: "insert",
			index: args.INDEX,
			value: parseJsonDocument(this.scratch.Cast.toString(args.VALUE))
		});
	}
	swapItems(args, util) {
		this.edit(args, util, {
			kind: "swap",
			a: args.A,
			b: args.B
		});
	}
	edit(args, util, edit) {
		const name = this.name(args.NAME);
		const root = this.requireDataByName(util, name);
		const candidate = editArray(root, this.path(args.PATH), edit);
		if (candidate !== root) this.commitEdit(util.target, name, candidate);
	}
	commitEdit(target, name, candidate) {
		checkSize(candidate);
		this.assertCandidate(target, name, candidate);
		this.setBinding(target, name, candidate);
	}
	setJsonAtPath(args, util) {
		const name = this.name(args.NAME);
		const updated = setAtPath(this.requireDataByName(util, name), this.path(args.PATH), parseJson$1(this.scratch.Cast.toString(args.VALUE)));
		this.assertCandidate(util.target, name, updated);
		this.setBinding(util.target, name, updated);
	}
	deleteAtPath(args, util) {
		const name = this.name(args.NAME);
		const updated = deleteAtPath(this.requireDataByName(util, name), this.path(args.PATH));
		this.assertCandidate(util.target, name, updated);
		this.setBinding(util.target, name, updated);
	}
	keysAtPath(args, util) {
		return JSON.stringify(keysAtPath(this.requireData(util, args.NAME), this.path(args.PATH)));
	}
	lengthAtPath(args, util) {
		return lengthAtPath(this.requireData(util, args.NAME), this.path(args.PATH));
	}
	forEachAtPath(args, util) {
		let state = util.stackFrame[LOOP_STATE];
		const stack = this.stackFor(util.thread);
		if (!state) {
			state = {
				entries: iterationEntries(this.requireData(util, args.NAME), this.path(args.PATH), this.scratch.Cast.toNumber(args.MAX)),
				cursor: 0,
				active: false
			};
			util.stackFrame[LOOP_STATE] = state;
		} else if (state.active) {
			if (stack.at(-1)?.index === state.cursor) stack.pop();
			state.cursor += 1;
			state.active = false;
		}
		const entry = state.entries[state.cursor];
		if (!entry) {
			delete util.stackFrame[LOOP_STATE];
			if (stack.length === 0) this.iterationStacks.delete(util.thread);
			return;
		}
		stack.push({
			...entry,
			index: state.cursor
		});
		state.active = true;
		util.startBranch(1, true);
	}
	currentKey(_args, util) {
		return this.currentIteration(util.thread).key;
	}
	currentIndex(_args, util) {
		return this.currentIteration(util.thread).index;
	}
	currentValueJson(_args, util) {
		return stringifyJson(this.currentIteration(util.thread).value);
	}
	currentJsonAtPath(args, util) {
		return stringifyJson(this.currentValueAt(util.thread, args.PATH));
	}
	currentTextAtPath(args, util) {
		return scalarToText(this.currentValueAt(util.thread, args.PATH));
	}
	defineSchema(args, util) {
		this.requireSchemaSupport();
		const reference = parseSchemaReference(args.SCHEMA_ID, args.VERSION);
		const document = parseSchemaDocument(this.scratch.Cast.toString(args.TEXT), reference);
		this.schemaRegistryFor(util.target).set(schemaKey(reference), schemaEntry(reference, document));
	}
	beginSchema(args, util) {
		this.requireSchemaSupport();
		const reference = parseSchemaReference(args.SCHEMA_ID, args.VERSION);
		const additionalProperties = parseAdditionalProperties(this.scratch.Cast.toString(args.EXTRA), reference);
		this.schemaDrafts.set(util.target, beginSchemaDraft(reference, additionalProperties));
	}
	addSchemaProperty(args, util) {
		this.requireSchemaSupport();
		const draft = this.requireDraft(util.target);
		addDraftProperty(draft, this.scratch.Cast.toString(args.PROPERTY), this.scratch.Cast.toString(args.TYPE), parseRequiredFlag(this.scratch.Cast.toString(args.REQUIRED), draft.reference));
	}
	commitSchema(_args, util) {
		this.requireSchemaSupport();
		const draft = this.requireDraft(util.target);
		const entry = schemaEntry(draft.reference, draftToSchemaDocument(draft));
		this.schemaRegistryFor(util.target).set(schemaKey(draft.reference), entry);
		this.schemaDrafts.delete(util.target);
	}
	hasSchema(args, util) {
		this.requireSchemaSupport();
		return this.schemaRegistryFor(util.target).has(schemaKey(parseSchemaReference(args.SCHEMA_ID, args.VERSION)));
	}
	deleteSchema(args, util) {
		this.requireSchemaSupport();
		const reference = parseSchemaReference(args.SCHEMA_ID, args.VERSION);
		if (!this.schemaRegistryFor(util.target).delete(schemaKey(reference))) this.schemaNotFound(reference);
	}
	parseJsonWithSchema(args, util) {
		this.storeWithSchema(args, util, parseJsonDocument, "json");
	}
	parseYamlWithSchema(args, util) {
		this.storeWithSchema(args, util, parseYamlDocument, "yaml");
	}
	schemaOf(args, util) {
		this.requireSchemaSupport();
		const name = this.name(args.NAME);
		const binding = this.registryFor(util.target).get(name);
		if (binding === void 0) this.dataNotFound(name);
		const reference = binding.schemaRef;
		return stringifyJson(reference === void 0 ? {} : {
			id: reference.id,
			version: reference.version
		});
	}
	lastError() {
		return this.lastFailure;
	}
	/** Parses a document and binds it only when the whole value matches the referenced Schema. */
	storeWithSchema(args, util, decode, nativeRepresentation) {
		this.requireSchemaSupport();
		const reference = parseSchemaReference(args.SCHEMA_ID, args.VERSION);
		const entry = this.requireSchema(util.target, reference);
		const name = this.name(args.NAME);
		const candidate = decode(this.scratch.Cast.toString(args.TEXT));
		assertValueMatchesSchema(candidate, entry, name);
		this.setBinding(util.target, name, candidate, nativeRepresentation, entry.reference);
	}
	/**
	* Checks a candidate for a schema-bound binding before it replaces the stored value. Every path
	* writer builds its candidate immutably, so a rejection leaves the previous binding untouched.
	*/
	assertCandidate(target, name, candidate) {
		const reference = this.registryFor(target).get(name)?.schemaRef;
		if (reference === void 0) return;
		assertValueMatchesSchema(candidate, this.requireSchema(target, reference), name);
	}
	requireSchema(target, reference) {
		const entry = this.schemaRegistryFor(target).get(schemaKey(reference));
		if (entry === void 0) this.schemaNotFound(reference);
		return entry;
	}
	requireDraft(target) {
		const draft = this.schemaDrafts.get(target);
		if (!draft) throw new StructuredDataError("INVALID_SCHEMA", "No schema definition is open; use the begin schema block first.");
		return draft;
	}
	schemaRegistryFor(target) {
		let registry = this.schemaRegistries.get(target);
		if (!registry) {
			registry = /* @__PURE__ */ new Map();
			this.schemaRegistries.set(target, registry);
		}
		return registry;
	}
	requireDocumentTreeSupport() {
		if (this.enabled && this.documentTreeEnabled) return;
		throw new StructuredDataError("DATA_NOT_FOUND", "Copying document trees is off; set STRUCTURED_DATA_MVP and STRUCTURED_DOCUMENT_TREE before the extension loads.");
	}
	requireSchemaSupport() {
		if (this.schemaEnabled) return;
		throw new StructuredDataError("INVALID_SCHEMA", "Schema support is off; set STRUCTURED_SCHEMA before the extension loads.");
	}
	schemaNotFound(reference) {
		throw new StructuredDataError("SCHEMA_NOT_FOUND", `Schema does not exist: ${schemaKey(reference)}`, {
			schemaId: reference.id,
			schemaVersion: reference.version
		});
	}
	store(target, rawName, value, nativeRepresentation) {
		this.setBinding(target, this.name(rawName), value, nativeRepresentation);
	}
	requireData(util, rawName) {
		return this.requireDataByName(util, this.name(rawName));
	}
	requireDataByName({ target, thread }, name) {
		if (name === "@event") {
			const event = this.eventOf(thread);
			if (event === void 0) throw new StructuredDataError("DATA_NOT_FOUND", `${EVENT_NAME} is only there while a script handles an event.`);
			return event;
		}
		const binding = this.registryFor(target).get(name);
		if (binding === void 0) this.dataNotFound(name);
		return binding.value;
	}
	eventOf(thread) {
		return eventOf(this.scratch.vm?.runtime, thread);
	}
	/** All receivers of an event share it, so nothing can take its place or change it. */
	refuseEvent(name) {
		if (name === "@event") throw new StructuredDataError("INVALID_NAME", `${EVENT_NAME} is the event being handled, and cannot be changed.`);
	}
	registryFor(target) {
		let registry = this.registries.get(target);
		if (!registry) {
			registry = /* @__PURE__ */ new Map();
			this.registries.set(target, registry);
		}
		return registry;
	}
	setBinding(target, name, value, nativeRepresentation, schemaRef) {
		this.refuseEvent(name);
		const registry = this.registryFor(target);
		const previous = registry.get(name);
		const retainedRepresentation = nativeRepresentation ?? previous?.nativeRepresentation ?? "json";
		const retainedSchemaRef = schemaRef ?? (nativeRepresentation === void 0 ? previous?.schemaRef : void 0);
		registry.set(name, {
			value,
			revision: this.nextRevision,
			nativeRepresentation: retainedRepresentation,
			...retainedSchemaRef === void 0 ? {} : { schemaRef: retainedSchemaRef }
		});
		this.nextRevision += 1;
	}
	name(value) {
		const name = this.scratch.Cast.toString(value).trim();
		if (name.length === 0) throw new StructuredDataError("INVALID_NAME", "Structured data name cannot be empty.");
		return name;
	}
	dataNotFound(name) {
		throw new StructuredDataError("DATA_NOT_FOUND", `Structured data does not exist: ${name}`);
	}
	currentIteration(thread) {
		const current = this.iterationStacks.get(thread)?.at(-1);
		if (!current) throw new StructuredDataError("ITERATION_CONTEXT_REQUIRED", "This reporter is only valid inside an active iteration.");
		return current;
	}
	/** Reads a path relative to the innermost entry; the loop context is checked before the path. */
	currentValueAt(thread, rawPath) {
		const { value } = this.currentIteration(thread);
		return getAtPath(value, this.path(rawPath));
	}
	stackFor(thread) {
		let stack = this.iterationStacks.get(thread);
		if (!stack) {
			stack = [];
			this.iterationStacks.set(thread, stack);
		}
		return stack;
	}
	path(value) {
		return parsePath(this.scratch.Cast.toString(value));
	}
	clearRuntimeState() {
		this.observations.clear();
		for (const projection of this.sourceProjections) projection.clear();
		this.namedDataProvider?.clearSession();
		this.registries = /* @__PURE__ */ new WeakMap();
		this.schemaRegistries = /* @__PURE__ */ new WeakMap();
		this.schemaDrafts = /* @__PURE__ */ new WeakMap();
		this.iterationStacks = /* @__PURE__ */ new WeakMap();
		this.observationEpoch += 1;
		this.nextRevision = 1;
	}
	toScratchBlock(block) {
		const failing = canFail(block.opcode);
		return {
			opcode: block.opcode,
			func: blockMethod(block.opcode),
			blockType: this.scratch.BlockType[block.blockType],
			text: ((isJapanese(this.scratch.translate) ? japanese[block.opcode] : void 0) ?? this.scratch.translate(block.text)) + (failing ? ` [${FAILURE_ARGUMENT}]` : ""),
			...failing && this.hidesDefaultFailureMode && !SOURCE_EDITOR_OPCODES.has(block.opcode) ? { extensions: [HIDE_DEFAULT_EXTENSION] } : {},
			arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, argument]) => [name, {
				type: this.scratch.ArgumentType[argument.type],
				defaultValue: argument.defaultValue,
				...argument.menu === void 0 ? {} : { menu: argument.menu }
			}]).concat(failing ? [[FAILURE_ARGUMENT, {
				type: this.scratch.ArgumentType.STRING,
				defaultValue: "continue",
				menu: FAILURE_MENU
			}]] : []))
		};
	}
};
Object.freeze({
	formatVersion: 1,
	id: extensionConfig.id,
	unsandboxed: extensionConfig.unsandboxed ? "required" : "not-needed"
});
/** The caller supplies the member host and owns registration and lifetime. */
function createExtension(scratch) {
	return new StructuredDataExtension(scratch);
}
if (extensionConfig.unsandboxed && !Scratch.extensions.unsandboxed) throw new Error(`${extensionConfig.name} must run unsandboxed.`);
Scratch.extensions.register(createExtension(Scratch));

})(Scratch);
