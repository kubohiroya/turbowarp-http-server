// Name: TurboWarp-HTTP-Server
// ID: kubohiroyaturbowarphttpserver
// Description: Connect TurboWarp blocks to an HTTP bridge server over WebSocket.
// By: Hiroya Kubo
// License: MPL-2.0
// Version: 0.14.10
// Package: @kubohiroya/turbowarp-http-server
// Repository: https://github.com/kubohiroya/turbowarp-http-server

(function (Scratch) {
  'use strict';

//#region src/config.ts
var extensionConfig = {
	id: "kubohiroyaturbowarphttpserver",
	slug: "turbowarp-http-server",
	name: "TurboWarp-HTTP-Server",
	description: "Connect TurboWarp blocks to an HTTP bridge server over WebSocket.",
	author: "Hiroya Kubo",
	license: "MPL-2.0",
	unsandboxed: true,
	docsURI: "https://kubohiroya.github.io/turbowarp-http-server/",
	blockIconURI: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0OCA0OCI+PHBhdGggZD0iTTI4LjAgMjcuMEwyOC4wIDUuME0yOC4wIDI3LjBMNDMuNiAxMS40TTI4LjAgMjcuMEw1MC4wIDI3LjBNMjguMCAyNy4wTDQzLjYgNDIuNk0yOC4wIDI3LjBMMjguMCA0OS4wTTI4LjAgMjcuMEwxMi40IDQyLjZNMjguMCAyNy4wTDYuMCAyNy4wTTI4LjAgMjcuMEwxMi40IDExLjQiIHN0cm9rZT0iIzI1NjNFQiIgc3Ryb2tlLXdpZHRoPSIxLjA0IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNMjguMCAxMC4wTDQwLjAgMTUuMEw0NS4wIDI3LjBMNDAuMCAzOS4wTDI4LjAgNDQuMEwxNi4wIDM5LjBMMTEuMCAyNy4wTDE2LjAgMTUuMFoiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzI1NjNFQiIgc3Ryb2tlLXdpZHRoPSIxLjMiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cGF0aCBkPSJNMjIuNSAyMWgxMS41bDcgN3YxNC41YTIgMiAwIDAgMS0yIDJIMjIuNWEyIDIgMCAwIDEtMi0yVjIzYTIgMiAwIDAgMSAyLTJ6IiBmaWxsPSIjZmZmIiBzdHJva2U9IiMxNjMwNUMiIHN0cm9rZS13aWR0aD0iMi40IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTM0IDIxdjdoNyIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMTYzMDVDIiBzdHJva2Utd2lkdGg9IjIuNCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwYXRoIGQ9Ik0yNS41IDMzLjVoOS41TTI1LjUgMzkuNWg0LjUiIHN0cm9rZT0iIzE2MzA1QyIgc3Ryb2tlLXdpZHRoPSIyLjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjxwYXRoIGQ9Ik0xNCAwVjguMCIgc3Ryb2tlPSIjMTYzMDVDIiBzdHJva2Utd2lkdGg9IjEuNSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PHBhdGggZD0iTTEyLjMgOC41TDYuMSA2LjlMMy4xIDIuOU0xNS43IDguNUwyMS45IDYuOUwyNC45IDIuOU0xMi4zIDEwLjBMNS40IDkuOUwyLjEgNi45TTE1LjcgMTAuMEwyMi42IDkuOUwyNS45IDYuOU0xMi4zIDExLjhMNS40IDExLjlMMi4xIDE0LjlNMTUuNyAxMS44TDIyLjYgMTEuOUwyNS45IDE0LjlNMTIuMyAxMy4zTDYuMSAxNC45TDMuMSAxOC45TTE1LjcgMTMuM0wyMS45IDE0LjlMMjQuOSAxOC45IiBmaWxsPSJub25lIiBzdHJva2U9IiMxNjMwNUMiIHN0cm9rZS13aWR0aD0iMS4wNSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PGNpcmNsZSBjeD0iMTQiIGN5PSIxMC45IiByPSIzLjQiIGZpbGw9IiMxNjMwNUMiLz48Y2lyY2xlIGN4PSIxNCIgY3k9IjE1LjEiIHI9IjIuMyIgZmlsbD0iIzE2MzA1QyIvPjwvc3ZnPg=="
};
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-extension-data-editor@0.13.12_react@18.3.1/node_modules/@kubohiroya/turbowarp-extension-data-editor/dist/fixed-input-schema.js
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
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-extension-data-editor@0.13.12_react@18.3.1/node_modules/@kubohiroya/turbowarp-extension-data-editor/dist/fixed-input-bindings.js
/** Reads a saved number. Spellings such as `001` are projections only; blank and nonfinite text throws. */
function readFixedNumber(value) {
	if (typeof value !== "string" && typeof value !== "number" || typeof value === "string" && value.trim() === "") throw new TypeError("Invalid numeric projection.");
	const number = Number(value);
	if (!Number.isFinite(number)) throw new TypeError("Invalid numeric projection.");
	return number;
}
var validateCandidate = ({ argument, validate }, accepts) => (candidate, _context, snapshot) => {
	try {
		if (accepts(candidate) && (!validate || validate(candidate, snapshot))) return [];
	} catch (_a) {}
	return [{
		path: argument,
		message: "Check this value before saving."
	}];
};
var labelled = ({ label, help }) => ({
	...label === void 0 ? {} : { label },
	...help === void 0 ? {} : { help }
});
/** A number input: old spellings are shown, and only a strict new number is written. */
function fixedNumberBinding(options) {
	return {
		argument: options.argument,
		schemaBundle: options.schemaBundle,
		control: {
			kind: "number",
			...labelled(options)
		},
		read: readFixedNumber,
		encode(value) {
			const parsed = parseFixedNumberInput(value);
			if (parsed.kind !== "valid") throw new TypeError("Invalid new number.");
			return parsed.token;
		},
		validateCandidate: validateCandidate(options, (candidate) => {
			readFixedNumber(candidate);
			return true;
		})
	};
}
/** A closed list of values. An unknown saved value is shown as it is until a choice replaces it. */
function fixedChoiceBinding(options) {
	const { choices, normalize = (value) => value } = options;
	const known = (value) => choices.some((choice) => choice.value === value);
	return {
		argument: options.argument,
		schemaBundle: options.schemaBundle,
		control: {
			kind: "enum",
			...labelled(options),
			choices
		},
		read(value) {
			if (typeof value !== "string") throw new TypeError("Invalid string projection.");
			const choice = normalize(value);
			return known(choice) ? choice : value;
		},
		encode(value) {
			if (typeof value !== "string" || !known(value)) throw new TypeError("Invalid new enum value.");
			return value;
		},
		validateCandidate: validateCandidate(options, known)
	};
}
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-extension-data-editor@0.13.12_react@18.3.1/node_modules/@kubohiroya/turbowarp-extension-data-editor/dist/block-editor-registration.js
var methods = {
	fixedInputs: "registerFixedInputEditor",
	schemaBundles: "registerSchemaBundle",
	sourceEditors: "registerSourceEditor"
};
/** Registers at once, and again for each project until disposed. Kinds that the GUI lacks are left out. */
function startRegistration(scratch, runtime, definitions) {
	const { gui = {} } = scratch || {};
	const api = gui.blockEditors;
	if (!api || api.apiVersion !== 1) return void 0;
	const kinds = Object.keys(methods).filter((kind) => definitions[kind] && typeof api[methods[kind]] === "function");
	if (!kinds.length) return void 0;
	const events = runtime || {};
	const removers = [];
	let registered = false;
	let disposed = false;
	let between = false;
	const release = () => {
		registered = false;
		for (const remove of removers.splice(0).reverse()) remove();
	};
	const read = () => kinds.map((kind) => [methods[kind], definitions[kind]()]);
	const add = (groups) => {
		registered = true;
		try {
			for (const [method, group] of groups) for (const definition of group) {
				const remove = api[method](definition);
				if (typeof remove !== "function") throw new TypeError("Invalid block editor registration disposer.");
				removers.push(remove);
			}
		} catch (error) {
			release();
			throw error;
		}
	};
	const register = () => {
		if (!disposed && !registered) add(read());
	};
	const refresh = () => {
		if (disposed || between) return;
		const groups = read();
		release();
		add(groups);
	};
	const restore = () => {
		between = false;
		try {
			register();
		} catch (error) {
			console.error("Block editors were not registered again:", error);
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
		refresh,
		betweenProjects: () => between,
		dispose
	};
}
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-extension-data-editor@0.13.12_react@18.3.1/node_modules/@kubohiroya/turbowarp-extension-data-editor/dist/fixed-input-owner.js
/**
* For an extension whose blocks change: call `ensure` from each `getInfo`. It registers again only
* when the blocks or the GUI changed, or when the editors are not registered now.
*/
function createFixedInputRegistration(scratch, definitions, { waitForProject = false } = {}) {
	const host = scratch || {};
	let current;
	let activeApi;
	let activeEditors = "";
	let disposed = false;
	const stop = () => {
		const previous = current;
		current = void 0;
		if (previous) previous.dispose();
	};
	return {
		ensure(opcodes) {
			if (disposed) return;
			const visible = definitions().filter((definition) => definition.opcodes.every((opcode) => opcodes.includes(opcode)));
			const { gui = {}, vm = {} } = host;
			const editors = visible.map(({ editorId }) => editorId).join("\n");
			if (current && gui.blockEditors === activeApi && editors === activeEditors) {
				if (!waitForProject || !current.betweenProjects()) current.register();
				return;
			}
			stop();
			if (!visible.length) return;
			activeApi = gui.blockEditors;
			activeEditors = editors;
			current = startRegistration(scratch, vm.runtime, { fixedInputs: () => visible });
		},
		dispose() {
			disposed = true;
			stop();
		}
	};
}
var block_editor_fixed_inputs_schema_default = {
	$schema: "https://json-schema.org/draft/2020-12/schema",
	$id: "https://kubohiroya.github.io/turbowarp-http-server/schemas/block-editor-fixed-inputs.schema.json",
	$defs: {
		"changeHandlerVariable": {
			"type": "object",
			"properties": { "AMOUNT": { "type": "number" } },
			"required": ["AMOUNT"],
			"additionalProperties": true
		},
		"setHttpStatus": {
			"type": "object",
			"properties": { "STATUS": { "type": "number" } },
			"required": ["STATUS"],
			"additionalProperties": true
		},
		"respondWithNamedBody": {
			"type": "object",
			"properties": {
				"KIND": {
					"type": "string",
					"enum": [
						"structured",
						"document",
						"binary",
						"asset"
					]
				},
				"SCOPE": {
					"type": "string",
					"enum": ["target", "project"]
				},
				"REPRESENTATION": {
					"type": "string",
					"enum": [
						"json",
						"yaml",
						"html",
						"markdown",
						"raw"
					]
				},
				"MAX_BYTES": {
					"type": "number",
					"minimum": 1,
					"exclusiveMaximum": 9007199254740992
				}
			},
			"required": [
				"KIND",
				"SCOPE",
				"REPRESENTATION",
				"MAX_BYTES"
			],
			"additionalProperties": true
		},
		"markdownHeading": {
			"type": "object",
			"properties": { "LEVEL": { "type": "number" } },
			"required": ["LEVEL"],
			"additionalProperties": true
		}
	}
};
//#endregion
//#region src/fixed-input-schema.ts
var repository$1 = "turbowarp-http-server";
/** The owner JSON document is canonical; this selects a primitive field fragment. */
function fixedInputBundle(opcode, argument) {
	const source = {
		repository: repository$1,
		path: "schemas/block-editor-fixed-inputs.schema.json",
		symbol: `#/$defs/${opcode}/properties/${argument}`
	};
	const blocks = block_editor_fixed_inputs_schema_default.$defs;
	return {
		identity: {
			ownerId: repository$1,
			contractId: opcode,
			revision: "fixed-inputs-v1",
			variantId: argument
		},
		dialect: "2020-12",
		root: {
			retrievalUri: block_editor_fixed_inputs_schema_default.$id,
			document: blocks[opcode].properties[argument],
			artifact: {
				role: "canonical-schema",
				source
			}
		},
		resources: [],
		provenance: {
			canonicalSources: [source, {
				repository: repository$1,
				path: "src/extension.ts",
				symbol: opcode
			}],
			generatedFiles: [],
			referenceSchemas: [],
			generationSources: []
		}
	};
}
//#endregion
//#region src/fixed-input-editors.ts
var extensionId = "kubohiroyaturbowarphttpserver";
var repository = "turbowarp-http-server";
var number = (opcode, argument, validate) => fixedNumberBinding({
	argument,
	schemaBundle: fixedInputBundle(opcode, argument),
	...validate ? { validate } : {}
});
var choice = (opcode, argument, values, normalize) => fixedChoiceBinding({
	argument,
	schemaBundle: fixedInputBundle(opcode, argument),
	choices: values.map((value) => ({ value })),
	normalize
});
var editor = (opcode, bindings) => ({
	apiVersion: 1,
	extensionId,
	editorId: `${opcode}-fixed-inputs`,
	opcodes: [`${extensionId}_${opcode}`],
	contractId: `${repository}/${opcode}`,
	contractRevision: "fixed-inputs-v1",
	bindings,
	validationContext: () => ({
		consumerId: repository,
		nowMs: 0,
		settings: null
	})
});
/** The runtime drops the fraction before it uses the size. */
var isBodySize = (candidate) => {
	const size = Math.trunc(readFixedNumber(candidate));
	return Number.isSafeInteger(size) && size >= 1;
};
var lowercase = (value) => value.toLowerCase();
var fixedInputEditors = [
	editor("changeHandlerVariable", [number("changeHandlerVariable", "AMOUNT")]),
	editor("setHttpStatus", [number("setHttpStatus", "STATUS")]),
	editor("respondWithNamedBody", [
		choice("respondWithNamedBody", "KIND", [
			"structured",
			"document",
			"binary",
			"asset"
		], lowercase),
		choice("respondWithNamedBody", "SCOPE", ["target", "project"], lowercase),
		choice("respondWithNamedBody", "REPRESENTATION", [
			"json",
			"yaml",
			"html",
			"markdown",
			"raw"
		], lowercase),
		number("respondWithNamedBody", "MAX_BYTES", isBodySize)
	]),
	editor("markdownHeading", [number("markdownHeading", "LEVEL")])
];
var fixedInputRegistration = (scratch) => createFixedInputRegistration(scratch, () => fixedInputEditors, { waitForProject: true });
var block_definitions_default = {
	extensionName: "TurboWarp-HTTP-Server",
	menus: { "routeMethods": {
		"acceptReporters": false,
		"items": [
			"GET",
			"POST",
			"PUT",
			"PATCH",
			"DELETE",
			"OPTIONS",
			{
				"text": "any method",
				"value": "ALL"
			}
		]
	} },
	blocks: [
		{
			"opcode": "setServerUrl",
			"blockType": "COMMAND",
			"text": "set HTTP bridge URL to [URL]",
			"description": "Sets the WebSocket URL used to reach the HTTP bridge server.",
			"arguments": { "URL": {
				"type": "STRING",
				"defaultValue": "ws://127.0.0.1:8787/ws"
			} }
		},
		{
			"opcode": "connect",
			"blockType": "COMMAND",
			"text": "connect to HTTP bridge",
			"description": "Opens a WebSocket connection to the configured HTTP bridge server.",
			"arguments": {}
		},
		{
			"opcode": "disconnect",
			"blockType": "COMMAND",
			"text": "disconnect from HTTP bridge",
			"description": "Closes the current bridge connection.",
			"arguments": {}
		},
		{
			"opcode": "isConnected",
			"blockType": "BOOLEAN",
			"text": "HTTP bridge connected?",
			"description": "Reports whether the bridge WebSocket is currently open.",
			"arguments": {}
		},
		{
			"opcode": "sendText",
			"blockType": "COMMAND",
			"text": "send [MESSAGE] to HTTP bridge",
			"description": "Sends a text message to the connected HTTP bridge server.",
			"arguments": { "MESSAGE": {
				"type": "STRING",
				"defaultValue": "{\"type\":\"ping\"}"
			} }
		},
		{
			"opcode": "lastMessage",
			"blockType": "REPORTER",
			"text": "last HTTP bridge message",
			"description": "Returns the most recent text message received from the bridge.",
			"arguments": {}
		},
		{
			"opcode": "whenHttpRequestReceived",
			"blockType": "HAT",
			"text": "when HTTP request received",
			"description": "Starts a TurboWarp handler thread when the bridge receives an HTTP request.",
			"arguments": {}
		},
		{
			"opcode": "whenHttpRouteRequested",
			"blockType": "HAT",
			"text": "when HTTP [METHOD] [PATH] is requested",
			"description": "Starts the script when a request has this method and path. In the path, `:name` accepts any text up to the next slash; read it with `path parameter [name]`. When several of these hats match, only the most specific one starts.",
			"arguments": {
				"METHOD": {
					"type": "STRING",
					"menu": "routeMethods",
					"defaultValue": "GET"
				},
				"PATH": {
					"type": "STRING",
					"defaultValue": "/hello"
				}
			}
		},
		{
			"opcode": "useHttpRequest",
			"blockType": "COMMAND",
			"text": "use HTTP request [ID]",
			"description": "Selects a pending request context by request ID.",
			"arguments": { "ID": {
				"type": "STRING",
				"defaultValue": "req-1"
			} }
		},
		{
			"opcode": "currentRequestId",
			"blockType": "REPORTER",
			"text": "current request ID",
			"description": "Returns the current HTTP request ID.",
			"arguments": {}
		},
		{
			"opcode": "currentHttpMethod",
			"blockType": "REPORTER",
			"text": "current HTTP method",
			"description": "Returns the current HTTP request method.",
			"arguments": {}
		},
		{
			"opcode": "currentRequestPath",
			"blockType": "REPORTER",
			"text": "current request path",
			"description": "Returns the current HTTP request path.",
			"arguments": {}
		},
		{
			"opcode": "currentRequestUrl",
			"blockType": "REPORTER",
			"text": "current request URL",
			"description": "Returns the current HTTP request URL.",
			"arguments": {}
		},
		{
			"opcode": "requestHeader",
			"blockType": "REPORTER",
			"text": "request header [NAME]",
			"description": "Returns the first value of a request header using case-insensitive lookup.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "accept"
			} }
		},
		{
			"opcode": "queryParameter",
			"blockType": "REPORTER",
			"text": "query parameter [NAME]",
			"description": "Returns the first query parameter value.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "q"
			} }
		},
		{
			"opcode": "pathParameter",
			"blockType": "REPORTER",
			"text": "path parameter [NAME]",
			"description": "Returns a route path parameter value.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "id"
			} }
		},
		{
			"opcode": "currentRequestBody",
			"blockType": "REPORTER",
			"text": "current request body",
			"description": "Returns the current textual request body, or an empty string for non-text bodies.",
			"arguments": {}
		},
		{
			"opcode": "currentRequestContentType",
			"blockType": "REPORTER",
			"text": "current request content type",
			"description": "Returns the current request Content-Type header.",
			"arguments": {}
		},
		{
			"opcode": "currentRequestClientAddress",
			"blockType": "REPORTER",
			"text": "current request client address",
			"description": "Returns the current request client address when available.",
			"arguments": {}
		},
		{
			"opcode": "setHandlerVariable",
			"blockType": "COMMAND",
			"text": "set handler variable [NAME] to [VALUE]",
			"description": "Sets a request-local variable that is discarded when the current HTTP response completes.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "value"
				},
				"VALUE": {
					"type": "STRING",
					"defaultValue": "0"
				}
			}
		},
		{
			"opcode": "changeHandlerVariable",
			"blockType": "COMMAND",
			"text": "change handler variable [NAME] by [AMOUNT]",
			"description": "Changes a request-local numeric variable using Scratch number conversion rules.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "value"
				},
				"AMOUNT": {
					"type": "NUMBER",
					"defaultValue": 1
				}
			}
		},
		{
			"opcode": "handlerVariable",
			"blockType": "REPORTER",
			"text": "handler variable [NAME]",
			"description": "Returns a request-local handler variable, or an empty string when it does not exist.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "value"
			} }
		},
		{
			"opcode": "handlerVariableExists",
			"blockType": "BOOLEAN",
			"text": "handler variable [NAME] exists?",
			"description": "Reports whether a request-local handler variable exists.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "value"
			} }
		},
		{
			"opcode": "deleteHandlerVariable",
			"blockType": "COMMAND",
			"text": "delete handler variable [NAME]",
			"description": "Deletes a request-local handler variable.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "value"
			} }
		},
		{
			"opcode": "clearHandlerVariables",
			"blockType": "COMMAND",
			"text": "delete all handler variables",
			"description": "Deletes all request-local handler variables for the current HTTP handler.",
			"arguments": {}
		},
		{
			"opcode": "listHandlerVariables",
			"blockType": "REPORTER",
			"text": "active handler variables",
			"description": "Returns comma-separated names of request-local handler variables.",
			"arguments": {}
		},
		{
			"opcode": "currentAuthType",
			"blockType": "REPORTER",
			"text": "current auth type",
			"description": "Returns the current authentication type, such as digest or oauth.",
			"arguments": {}
		},
		{
			"opcode": "currentAuthenticatedUser",
			"blockType": "REPORTER",
			"text": "current authenticated user",
			"description": "Returns the authenticated username or a stable user-like profile field when available.",
			"arguments": {}
		},
		{
			"opcode": "currentAuthProvider",
			"blockType": "REPORTER",
			"text": "current auth provider",
			"description": "Returns the authentication provider name when available.",
			"arguments": {}
		},
		{
			"opcode": "currentAuthProfileJson",
			"blockType": "REPORTER",
			"text": "current auth profile JSON",
			"description": "Returns the provider profile object as JSON when available.",
			"arguments": {}
		},
		{
			"opcode": "authProfileField",
			"blockType": "REPORTER",
			"text": "auth profile field [NAME]",
			"description": "Returns a top-level or dotted field from the provider profile object.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "email"
			} }
		},
		{
			"opcode": "currentResponseStatus",
			"blockType": "REPORTER",
			"text": "current response status",
			"description": "Returns the response status currently being built.",
			"arguments": {}
		},
		{
			"opcode": "setHttpStatus",
			"blockType": "COMMAND",
			"text": "set HTTP status [STATUS]",
			"description": "Sets the current response status.",
			"arguments": { "STATUS": {
				"type": "NUMBER",
				"defaultValue": 200
			} }
		},
		{
			"opcode": "setResponseHeader",
			"blockType": "COMMAND",
			"text": "set response header [NAME] to [VALUE]",
			"description": "Sets a response header for the current request.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "content-type"
				},
				"VALUE": {
					"type": "STRING",
					"defaultValue": "text/plain; charset=utf-8"
				}
			}
		},
		{
			"opcode": "removeResponseHeader",
			"blockType": "COMMAND",
			"text": "remove response header [NAME]",
			"description": "Removes a response header for the current request.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "content-type"
			} }
		},
		{
			"opcode": "responseHeader",
			"blockType": "REPORTER",
			"text": "response header [NAME]",
			"description": "Returns the first configured response header value.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "content-type"
			} }
		},
		{
			"opcode": "setResponseBody",
			"blockType": "COMMAND",
			"text": "set response body [BODY]",
			"description": "Sets the current response body without completing the response.",
			"arguments": { "BODY": {
				"type": "STRING",
				"defaultValue": "Hello"
			} }
		},
		{
			"opcode": "sendResponse",
			"blockType": "COMMAND",
			"text": "send response [BODY]",
			"description": "Sets the response body and completes the current request.",
			"arguments": { "BODY": {
				"type": "STRING",
				"defaultValue": "Hello"
			} }
		},
		{
			"opcode": "respondWithText",
			"blockType": "COMMAND",
			"text": "respond with text [BODY]",
			"description": "Responds with plain text.",
			"arguments": { "BODY": {
				"type": "STRING",
				"defaultValue": "Hello"
			} }
		},
		{
			"opcode": "respondWithHtml",
			"blockType": "COMMAND",
			"text": "respond with HTML [BODY]",
			"description": "Responds with HTML.",
			"arguments": { "BODY": {
				"type": "STRING",
				"defaultValue": "<p>Hello</p>"
			} }
		},
		{
			"opcode": "respondWithJson",
			"blockType": "COMMAND",
			"text": "respond with JSON [BODY]",
			"description": "Responds with JSON.",
			"arguments": { "BODY": {
				"type": "STRING",
				"defaultValue": "{\"ok\":true}"
			} }
		},
		{
			"opcode": "respondWithNamedBody",
			"blockType": "COMMAND",
			"text": "respond with named [NAMESPACE] [NAME] kind [KIND] scope [SCOPE] target [TARGET_ID] as [REPRESENTATION] max bytes [MAX_BYTES]",
			"description": "Completes the response with a named structured, document, binary, or asset snapshot resolved by the server.",
			"arguments": {
				"NAMESPACE": {
					"type": "STRING",
					"defaultValue": "asset"
				},
				"NAME": {
					"type": "STRING",
					"defaultValue": "avatar"
				},
				"KIND": {
					"type": "STRING",
					"defaultValue": "asset"
				},
				"SCOPE": {
					"type": "STRING",
					"defaultValue": "project"
				},
				"TARGET_ID": {
					"type": "STRING",
					"defaultValue": "Stage:1"
				},
				"REPRESENTATION": {
					"type": "STRING",
					"defaultValue": "raw"
				},
				"MAX_BYTES": {
					"type": "NUMBER",
					"defaultValue": 10485760
				}
			}
		},
		{
			"opcode": "recordHttpLog",
			"blockType": "COMMAND",
			"text": "record HTTP log [ENTRY]",
			"description": "Adds a structured HTTP log entry JSON string to the extension log buffer.",
			"arguments": { "ENTRY": {
				"type": "STRING",
				"defaultValue": "{\"method\":\"GET\",\"path\":\"/\",\"status\":200}"
			} }
		},
		{
			"opcode": "clearHttpLogs",
			"blockType": "COMMAND",
			"text": "clear HTTP logs",
			"description": "Clears the extension log buffer.",
			"arguments": {}
		},
		{
			"opcode": "httpLogViewerHtml",
			"blockType": "REPORTER",
			"text": "HTTP log viewer HTML",
			"description": "Returns a self-contained virtual-scroll HTML log viewer for buffered HTTP logs.",
			"arguments": {}
		},
		{
			"opcode": "httpLogViewerHtmlFromJson",
			"blockType": "REPORTER",
			"text": "HTTP log viewer HTML from [LOGS]",
			"description": "Returns a self-contained virtual-scroll HTML log viewer from a JSON array of log entries.",
			"arguments": { "LOGS": {
				"type": "STRING",
				"defaultValue": "[{\"method\":\"GET\",\"path\":\"/\",\"status\":200}]"
			} }
		},
		{
			"opcode": "newMarkdownDocument",
			"blockType": "REPORTER",
			"text": "new markdown document",
			"description": "Creates an empty Markdown builder handle.",
			"arguments": {}
		},
		{
			"opcode": "markdownHeading",
			"blockType": "REPORTER",
			"text": "markdown [DOC] with heading level [LEVEL] [TEXT]",
			"description": "Appends a Markdown heading and returns the same builder handle.",
			"arguments": {
				"DOC": {
					"type": "STRING",
					"defaultValue": "md:1"
				},
				"LEVEL": {
					"type": "NUMBER",
					"defaultValue": 1
				},
				"TEXT": {
					"type": "STRING",
					"defaultValue": "Title"
				}
			}
		},
		{
			"opcode": "markdownParagraph",
			"blockType": "REPORTER",
			"text": "markdown [DOC] with paragraph [TEXT]",
			"description": "Appends a Markdown paragraph and returns the same builder handle.",
			"arguments": {
				"DOC": {
					"type": "STRING",
					"defaultValue": "md:1"
				},
				"TEXT": {
					"type": "STRING",
					"defaultValue": "Hello"
				}
			}
		},
		{
			"opcode": "markdownBullet",
			"blockType": "REPORTER",
			"text": "markdown [DOC] with bullet [TEXT]",
			"description": "Appends a Markdown bullet and returns the same builder handle.",
			"arguments": {
				"DOC": {
					"type": "STRING",
					"defaultValue": "md:1"
				},
				"TEXT": {
					"type": "STRING",
					"defaultValue": "Item"
				}
			}
		},
		{
			"opcode": "markdownCodeBlock",
			"blockType": "REPORTER",
			"text": "markdown [DOC] with code [CODE] language [LANG]",
			"description": "Appends a fenced Markdown code block and returns the same builder handle.",
			"arguments": {
				"DOC": {
					"type": "STRING",
					"defaultValue": "md:1"
				},
				"CODE": {
					"type": "STRING",
					"defaultValue": "console.log('hello')"
				},
				"LANG": {
					"type": "STRING",
					"defaultValue": "js"
				}
			}
		},
		{
			"opcode": "renderMarkdown",
			"blockType": "REPORTER",
			"text": "render markdown [DOC]",
			"description": "Renders a Markdown builder handle to Markdown text.",
			"arguments": { "DOC": {
				"type": "STRING",
				"defaultValue": "md:1"
			} }
		},
		{
			"opcode": "newHtmlElement",
			"blockType": "REPORTER",
			"text": "new HTML element [TAG]",
			"description": "Creates an HTML element builder handle.",
			"arguments": { "TAG": {
				"type": "STRING",
				"defaultValue": "div"
			} }
		},
		{
			"opcode": "htmlText",
			"blockType": "REPORTER",
			"text": "HTML text [TEXT]",
			"description": "Creates an escaped HTML text node handle.",
			"arguments": { "TEXT": {
				"type": "STRING",
				"defaultValue": "Hello"
			} }
		},
		{
			"opcode": "htmlSetAttribute",
			"blockType": "REPORTER",
			"text": "HTML [NODE] with attribute [NAME] [VALUE]",
			"description": "Sets an escaped attribute on an HTML element and returns the same handle.",
			"arguments": {
				"NODE": {
					"type": "STRING",
					"defaultValue": "html:1"
				},
				"NAME": {
					"type": "STRING",
					"defaultValue": "class"
				},
				"VALUE": {
					"type": "STRING",
					"defaultValue": "content"
				}
			}
		},
		{
			"opcode": "htmlAppendChild",
			"blockType": "REPORTER",
			"text": "HTML [PARENT] with child [CHILD]",
			"description": "Appends a child node to an HTML element and returns the parent handle.",
			"arguments": {
				"PARENT": {
					"type": "STRING",
					"defaultValue": "html:1"
				},
				"CHILD": {
					"type": "STRING",
					"defaultValue": "html:2"
				}
			}
		},
		{
			"opcode": "renderHtml",
			"blockType": "REPORTER",
			"text": "render HTML [NODE]",
			"description": "Renders an HTML node handle to an HTML fragment.",
			"arguments": { "NODE": {
				"type": "STRING",
				"defaultValue": "html:1"
			} }
		},
		{
			"opcode": "renderHtmlDocument",
			"blockType": "REPORTER",
			"text": "render HTML document title [TITLE] body [BODY]",
			"description": "Renders a full HTML document from an HTML body node handle.",
			"arguments": {
				"TITLE": {
					"type": "STRING",
					"defaultValue": "Page"
				},
				"BODY": {
					"type": "STRING",
					"defaultValue": "html:1"
				}
			}
		}
	]
};
//#endregion
//#region src/protocol.ts
function normalizeHeaderName(name) {
	return name.trim().toLowerCase();
}
function isValidHttpStatus(status) {
	return Number.isInteger(status) && status >= 100 && status <= 599;
}
function isForbiddenResponseHeader(name) {
	return [
		"connection",
		"content-length",
		"transfer-encoding",
		"upgrade"
	].includes(normalizeHeaderName(name));
}
function validateHeaderName(name) {
	return /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name);
}
function validateHeaderValue(value) {
	return !/[\r\n]/.test(value);
}
function firstValue(values) {
	return values?.[0] ?? "";
}
//#endregion
//#region src/html-builder.ts
var HTML_TAGS = /* @__PURE__ */ new Set([
	"a",
	"article",
	"body",
	"button",
	"code",
	"dd",
	"div",
	"dl",
	"dt",
	"em",
	"footer",
	"form",
	"h1",
	"h2",
	"h3",
	"h4",
	"h5",
	"h6",
	"header",
	"img",
	"input",
	"label",
	"li",
	"main",
	"ol",
	"p",
	"pre",
	"section",
	"span",
	"strong",
	"table",
	"tbody",
	"td",
	"textarea",
	"th",
	"thead",
	"tr",
	"ul"
]);
var VOID_HTML_TAGS = /* @__PURE__ */ new Set(["img", "input"]);
var HTML_ATTRIBUTE = /^[a-zA-Z_:][a-zA-Z0-9:_.-]*$/;
var URL_ATTRIBUTES = /* @__PURE__ */ new Set([
	"action",
	"cite",
	"formaction",
	"href",
	"poster",
	"src",
	"xlink:href"
]);
var URL_LIST_ATTRIBUTES = /* @__PURE__ */ new Set(["srcset"]);
var SAFE_URL_SCHEMES = /* @__PURE__ */ new Set([
	"http",
	"https",
	"mailto",
	"tel"
]);
/** Blocks pass a node on by its handle, such as `html:1`. */
var HtmlBuilder = class {
	constructor() {
		this.nodes = /* @__PURE__ */ new Map();
		this.nextId = 1;
	}
	apply(operation, inputs) {
		const [first = "", second = "", third = ""] = inputs;
		if (operation === "element") return this.element(first);
		if (operation === "text") return this.text(first);
		if (operation === "attribute") return this.setAttribute(first, second, third);
		if (operation === "append") return this.append(first, second);
		if (operation === "render") return this.render(first);
		return this.document(first, second);
	}
	element(name) {
		const tag = name.trim().toLowerCase();
		return this.add({
			kind: "element",
			tag: HTML_TAGS.has(tag) ? tag : "div",
			attributes: /* @__PURE__ */ new Map(),
			children: []
		});
	}
	text(text) {
		return this.add({
			kind: "text",
			text
		});
	}
	setAttribute(handle, rawName, value) {
		const target = this.elementHandle(handle);
		const node = this.nodes.get(target);
		const name = rawName.trim();
		const normalizedName = name.toLowerCase();
		if (node?.kind === "element" && HTML_ATTRIBUTE.test(name) && !normalizedName.startsWith("on") && isSafeAttributeValue(normalizedName, value)) node.attributes.set(name, value);
		return target;
	}
	append(parentHandle, child) {
		const target = this.elementHandle(parentHandle);
		const parent = this.nodes.get(target);
		if (parent?.kind === "element" && this.nodes.has(child) && target !== child && !this.hasDescendant(child, target, /* @__PURE__ */ new Set())) parent.children.push(child);
		return target;
	}
	render(handle) {
		const node = this.nodes.get(handle);
		if (!node) return "";
		if (node.kind === "text") return escapeHtml(node.text);
		const attributes = [...node.attributes].map(([name, value]) => ` ${name}="${escapeHtml(value)}"`).join("");
		if (VOID_HTML_TAGS.has(node.tag)) return `<${node.tag}${attributes}>`;
		return `<${node.tag}${attributes}>${node.children.map((child) => this.render(child)).join("")}</${node.tag}>`;
	}
	document(title, body) {
		return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${this.render(body)}</body></html>`;
	}
	add(node) {
		const handle = `html:${this.nextId}`;
		this.nextId += 1;
		this.nodes.set(handle, node);
		return handle;
	}
	/** Something that is not an element becomes a new one, so that a chain of blocks goes on. */
	elementHandle(handle) {
		return this.nodes.get(handle)?.kind === "element" ? handle : this.element("div");
	}
	hasDescendant(handle, target, visited) {
		if (visited.has(handle)) return false;
		visited.add(handle);
		const node = this.nodes.get(handle);
		if (node?.kind !== "element") return false;
		return node.children.some((child) => child === target || this.hasDescendant(child, target, visited));
	}
};
function isSafeAttributeValue(name, value) {
	if (URL_LIST_ATTRIBUTES.has(name)) return value.split(",").every((candidate) => isSafeUrl(candidate.trim().split(/\s+/, 1)[0] ?? ""));
	return !URL_ATTRIBUTES.has(name) || isSafeUrl(value);
}
function isSafeUrl(value) {
	const compact = [...value].filter((character) => !isControlOrSpace(character)).join("");
	const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(compact)?.[1]?.toLowerCase();
	return scheme === void 0 || SAFE_URL_SCHEMES.has(scheme);
}
function isControlOrSpace(character) {
	const code = character.charCodeAt(0);
	return code <= 31 || code === 127 || /\s/.test(character);
}
function escapeHtml(value) {
	const entities = {
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;"
	};
	return value.replace(/[&<>"']/g, (character) => entities[character] ?? character);
}
var ROUTE_METHODS = [
	"GET",
	"POST",
	"PUT",
	"PATCH",
	"DELETE",
	"OPTIONS",
	"ALL"
];
var PARAMETER = /^:[\p{L}_][\p{L}\p{N}_]*$/u;
/** Either has a meaning in a URL or a router, or never reaches a server as written. */
var RESERVED = /[:*?#%{}\\]|\p{Cc}/u;
/** Returns null when the method or the path cannot be served. */
function parseHttpRoute(method, path) {
	if (!isRouteMethod(method)) return null;
	const trimmed = path.trim().normalize("NFC");
	const absolute = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
	const segments = [];
	const names = /* @__PURE__ */ new Set();
	for (const text of absolute.slice(1).split("/")) if (PARAMETER.test(text)) {
		const value = text.slice(1);
		if (names.has(value)) return null;
		names.add(value);
		segments.push({
			parameter: true,
			value
		});
	} else {
		if (RESERVED.test(text) || text === "." || text === "..") return null;
		segments.push({
			parameter: false,
			value: text
		});
	}
	return {
		method,
		path: absolute,
		segments
	};
}
/** Returns the path parameters when the route serves the request, and null otherwise. */
function matchHttpRoute(route, method, pathname) {
	const requested = method.toUpperCase() === "HEAD" ? "GET" : method.toUpperCase();
	if (route.method !== "ALL" && route.method !== requested) return null;
	const segments = decodePath(pathname).slice(1).split("/");
	if (segments.length !== route.segments.length) return null;
	const parameters = [];
	for (const [index, { parameter, value }] of route.segments.entries()) {
		const segment = segments[index] ?? "";
		if (!parameter) {
			if (segment !== value) return null;
		} else {
			if (segment === "") return null;
			parameters.push([value, decode(segment, decodeURIComponent)]);
		}
	}
	return Object.fromEntries(parameters);
}
/**
* Orders routes so that the first match is the most specific one: fixed text before a parameter,
* from left to right, and then one method before any method.
*/
function compareHttpRoutes(left, right) {
	if (left.segments.length !== right.segments.length) return left.segments.length - right.segments.length;
	for (const [index, { parameter }] of left.segments.entries()) {
		const difference = Number(parameter) - Number(right.segments[index]?.parameter);
		if (difference !== 0) return difference;
	}
	return Number(left.method === "ALL") - Number(right.method === "ALL");
}
function isRouteMethod(value) {
	return ROUTE_METHODS.includes(value);
}
/** Decodes a path as the router of the generated application does: `%2F` and `%25` stay encoded. */
function decodePath(pathname) {
	return decode(pathname.replace(/%25/gu, "%2525"), decodeURI);
}
function decode(value, decoder) {
	try {
		return decoder(value);
	} catch {
		return value.replace(/(?:%[0-9a-f]{2})+/giu, (encoded) => {
			try {
				return decoder(encoded);
			} catch {
				return encoded;
			}
		});
	}
}
//#endregion
//#region src/extension.ts
var blockDefinitions = block_definitions_default.blocks;
var DEFAULT_SERVER_URL = "ws://127.0.0.1:8787/ws";
var VALID_MARKDOWN_LANGUAGE = /^[a-zA-Z0-9_+.-]*$/;
var HTTP_REQUEST_HAT = "whenHttpRequestReceived";
var HTTP_ROUTE_HAT_OPCODE = `${extensionConfig.id}_whenHttpRouteRequested`;
var HTTP_REQUEST_HAT_OPCODE = `${extensionConfig.id}_${HTTP_REQUEST_HAT}`;
/** `Thread.STATUS_DONE` of the Scratch VM. */
var THREAD_DONE = 4;
var HANDLER_CHECK_INTERVAL_MS = 10;
/** Used when the bridge server is too old to say how long it waits. */
var DEFAULT_REQUEST_TIMEOUT_MS = 5e3;
var NAMED_BODY_KINDS = /* @__PURE__ */ new Set([
	"structured",
	"document",
	"binary",
	"asset"
]);
var NAMED_BODY_SCOPES = /* @__PURE__ */ new Set(["target", "project"]);
var NAMED_BODY_REPRESENTATIONS = /* @__PURE__ */ new Set([
	"json",
	"yaml",
	"html",
	"markdown",
	"raw"
]);
var TurboWarpHttpServerExtension = class {
	constructor() {
		this.fixedInputs = fixedInputRegistration(typeof Scratch === "undefined" ? void 0 : Scratch);
		this.serverUrl = DEFAULT_SERVER_URL;
		this.socket = null;
		this.lastReceivedMessage = "";
		this.nextHandleId = 1;
		this.httpLogs = [];
		this.markdownBuilders = /* @__PURE__ */ new Map();
		this.html = new HtmlBuilder();
		this.requestContexts = /* @__PURE__ */ new Map();
		this.currentRequestContextId = "";
		this.waitingRequestIds = [];
		this.activeRequest = null;
		this.startingRequestId = "";
		this.routeSearch = null;
		this.startingRouteScript = "";
		this.handlerCheck = null;
		this.threadRequests = /* @__PURE__ */ new WeakMap();
	}
	dispose() {
		this.dropRequests();
		this.fixedInputs.dispose();
	}
	getInfo() {
		this.fixedInputs.ensure(blockDefinitions.map((block) => `${extensionConfig.id}_${block.opcode}`));
		return {
			id: extensionConfig.id,
			name: Scratch.translate(block_definitions_default.extensionName),
			docsURI: extensionConfig.docsURI,
			blockIconURI: extensionConfig.blockIconURI,
			blocks: blockDefinitions.map((block) => this.toScratchBlock(block)),
			menus: Object.fromEntries(Object.entries(block_definitions_default.menus).map(([id, { acceptReporters, items }]) => [id, {
				acceptReporters,
				items: items.map((item) => typeof item === "string" ? item : {
					text: Scratch.translate(item.text),
					value: item.value
				})
			}]))
		};
	}
	setServerUrl(args) {
		this.serverUrl = Scratch.Cast.toString(args.URL).trim() || DEFAULT_SERVER_URL;
	}
	connect() {
		if (this.isConnected()) return;
		this.disconnect();
		const socket = new WebSocket(this.serverUrl);
		this.socket = socket;
		socket.addEventListener("message", (event) => {
			this.lastReceivedMessage = this.stringifyMessage(event.data);
			this.recordLogMessage(this.lastReceivedMessage);
			this.receiveBridgeMessage(this.lastReceivedMessage);
		});
		const closed = () => {
			if (this.socket !== socket) return;
			this.socket = null;
			this.dropRequests();
		};
		socket.addEventListener("close", closed);
		socket.addEventListener("error", closed);
	}
	disconnect() {
		this.socket?.close();
		this.socket = null;
		this.dropRequests();
	}
	isConnected() {
		return this.socket?.readyState === WebSocket.OPEN;
	}
	sendText(args) {
		if (!this.isConnected() || this.socket === null) return;
		this.socket.send(Scratch.Cast.toString(args.MESSAGE));
	}
	lastMessage() {
		return this.lastReceivedMessage;
	}
	/** Runs once for each script when a request starts it, before the blocks under the hat run. */
	whenHttpRequestReceived(_args, util) {
		if (this.startingRequestId === "") return false;
		if (util?.thread) this.threadRequests.set(util.thread, {
			id: this.startingRequestId,
			startedByHat: true
		});
		return true;
	}
	/** Runs twice for each script: first to find the scripts that serve the request, then to start one of them. */
	whenHttpRouteRequested(args, util) {
		const thread = util?.thread;
		if (!thread) return false;
		const script = `${thread.target?.id ?? ""} ${thread.topBlock ?? ""}`;
		if (this.routeSearch) {
			const { request, best } = this.routeSearch;
			const route = parseHttpRoute(Scratch.Cast.toString(args.METHOD), Scratch.Cast.toString(args.PATH));
			const parameters = route && matchHttpRoute(route, request.method, request.path);
			if (route && parameters) {
				const found = {
					script,
					original: thread.target?.isOriginal !== false,
					route,
					parameters
				};
				if (!best || isBetterMatch(found, best)) this.routeSearch.best = found;
			}
			return false;
		}
		if (this.startingRequestId === "" || this.startingRouteScript !== script) return false;
		this.threadRequests.set(thread, {
			id: this.startingRequestId,
			startedByHat: true
		});
		return true;
	}
	useHttpRequest(args, util) {
		const id = Scratch.Cast.toString(args.ID);
		if (!this.requestContexts.has(id)) return;
		const thread = util?.thread;
		if (thread) {
			const startedByHat = this.threadRequests.get(thread)?.startedByHat ?? false;
			this.threadRequests.set(thread, {
				id,
				startedByHat
			});
			if (startedByHat) return;
		}
		this.currentRequestContextId = id;
	}
	currentRequestId(_args, util) {
		return this.currentContext(util)?.request.id ?? "";
	}
	currentHttpMethod(_args, util) {
		return this.currentContext(util)?.request.method ?? "";
	}
	currentRequestPath(_args, util) {
		return this.currentContext(util)?.request.path ?? "";
	}
	currentRequestUrl(_args, util) {
		return this.currentContext(util)?.request.url ?? "";
	}
	requestHeader(args, util) {
		const name = normalizeHeaderName(Scratch.Cast.toString(args.NAME));
		return firstValue(this.currentContext(util)?.request.headers[name]);
	}
	queryParameter(args, util) {
		return firstValue(this.currentContext(util)?.request.query[Scratch.Cast.toString(args.NAME)]);
	}
	pathParameter(args, util) {
		return this.currentContext(util)?.request.pathParams[Scratch.Cast.toString(args.NAME)] ?? "";
	}
	currentRequestBody(_args, util) {
		const body = this.currentContext(util)?.request.body;
		return body?.kind === "text" ? body.text : "";
	}
	currentRequestContentType(_args, util) {
		return this.requestHeader({ NAME: "content-type" }, util);
	}
	currentRequestClientAddress(_args, util) {
		return this.currentContext(util)?.request.clientAddress ?? "";
	}
	setHandlerVariable(args, util) {
		const context = this.mutableCurrentContext(util);
		if (!context) return;
		context.handlerVariables.set(Scratch.Cast.toString(args.NAME), Scratch.Cast.toString(args.VALUE));
	}
	changeHandlerVariable(args, util) {
		const context = this.mutableCurrentContext(util);
		if (!context) return;
		const name = Scratch.Cast.toString(args.NAME);
		const current = Scratch.Cast.toNumber(context.handlerVariables.get(name) ?? "");
		context.handlerVariables.set(name, current + Scratch.Cast.toNumber(args.AMOUNT));
	}
	handlerVariable(args, util) {
		return this.currentContext(util)?.handlerVariables.get(Scratch.Cast.toString(args.NAME)) ?? "";
	}
	handlerVariableExists(args, util) {
		return this.currentContext(util)?.handlerVariables.has(Scratch.Cast.toString(args.NAME)) ?? false;
	}
	deleteHandlerVariable(args, util) {
		this.mutableCurrentContext(util)?.handlerVariables.delete(Scratch.Cast.toString(args.NAME));
	}
	clearHandlerVariables(_args, util) {
		this.mutableCurrentContext(util)?.handlerVariables.clear();
	}
	listHandlerVariables(_args, util) {
		return Array.from(this.currentContext(util)?.handlerVariables.keys() ?? []).join(",");
	}
	currentAuthType(_args, util) {
		return this.currentContext(util)?.request.auth?.type ?? "";
	}
	currentAuthenticatedUser(_args, util) {
		const auth = this.currentContext(util)?.request.auth;
		if (!auth) return "";
		if (typeof auth.username === "string") return auth.username;
		const profile = auth.profile;
		return firstString(profile?.preferred_username, profile?.email, profile?.name, profile?.sub);
	}
	currentAuthProvider(_args, util) {
		return this.currentContext(util)?.request.auth?.provider ?? "";
	}
	currentAuthProfileJson(_args, util) {
		const profile = this.currentContext(util)?.request.auth?.profile;
		return profile ? JSON.stringify(profile) : "";
	}
	authProfileField(args, util) {
		const profile = this.currentContext(util)?.request.auth?.profile;
		return stringifyProfileValue(readProfileField(profile, Scratch.Cast.toString(args.NAME)));
	}
	currentResponseStatus(_args, util) {
		return this.currentContext(util)?.response.status ?? 200;
	}
	setHttpStatus(args, util) {
		const context = this.mutableCurrentContext(util);
		if (!context) return;
		const status = Math.trunc(Scratch.Cast.toNumber(args.STATUS));
		if (isValidHttpStatus(status)) context.response.status = status;
	}
	setResponseHeader(args, util) {
		const context = this.mutableCurrentContext(util);
		if (!context) return;
		const name = normalizeHeaderName(Scratch.Cast.toString(args.NAME));
		const value = Scratch.Cast.toString(args.VALUE);
		if (validateHeaderName(name) && validateHeaderValue(value) && !isForbiddenResponseHeader(name)) context.response.headers[name] = [value];
	}
	removeResponseHeader(args, util) {
		const context = this.mutableCurrentContext(util);
		if (!context) return;
		delete context.response.headers[normalizeHeaderName(Scratch.Cast.toString(args.NAME))];
	}
	responseHeader(args, util) {
		const name = normalizeHeaderName(Scratch.Cast.toString(args.NAME));
		return firstValue(this.currentContext(util)?.response.headers[name]);
	}
	setResponseBody(args, util) {
		const context = this.mutableCurrentContext(util);
		if (!context) return;
		context.response.body = {
			kind: "text",
			text: Scratch.Cast.toString(args.BODY)
		};
	}
	sendResponse(args, util) {
		const context = this.mutableCurrentContext(util);
		if (!context) return;
		context.response.body = {
			kind: "text",
			text: Scratch.Cast.toString(args.BODY)
		};
		this.completeResponse(context);
	}
	respondWithText(args, util) {
		this.setResponseHeader({
			NAME: "content-type",
			VALUE: "text/plain; charset=utf-8"
		}, util);
		this.sendResponse({ BODY: args.BODY }, util);
	}
	respondWithHtml(args, util) {
		this.setResponseHeader({
			NAME: "content-type",
			VALUE: "text/html; charset=utf-8"
		}, util);
		this.sendResponse({ BODY: args.BODY }, util);
	}
	respondWithJson(args, util) {
		this.setResponseHeader({
			NAME: "content-type",
			VALUE: "application/json; charset=utf-8"
		}, util);
		this.sendResponse({ BODY: args.BODY }, util);
	}
	respondWithNamedBody(args, util) {
		const context = this.mutableCurrentContext(util);
		if (!context) return;
		const kind = Scratch.Cast.toString(args.KIND).toLowerCase();
		const scope = Scratch.Cast.toString(args.SCOPE).toLowerCase();
		const representation = Scratch.Cast.toString(args.REPRESENTATION).toLowerCase();
		const maxBytes = Math.trunc(Scratch.Cast.toNumber(args.MAX_BYTES));
		if (!NAMED_BODY_KINDS.has(kind) || !NAMED_BODY_SCOPES.has(scope) || !NAMED_BODY_REPRESENTATIONS.has(representation) || !Number.isSafeInteger(maxBytes) || maxBytes < 1) {
			context.response.body = {
				kind: "unsupported",
				reason: "invalid_named_body"
			};
			this.completeResponse(context);
			return;
		}
		context.response.body = {
			kind: "named",
			reference: {
				namespace: Scratch.Cast.toString(args.NAMESPACE),
				name: Scratch.Cast.toString(args.NAME),
				kind,
				scope
			},
			representation,
			...scope === "target" ? { targetId: Scratch.Cast.toString(args.TARGET_ID) } : {},
			maxBytes
		};
		this.completeResponse(context);
	}
	receiveBridgeRequestForTest(request) {
		this.acceptBridgeRequest(request);
	}
	recordHttpLog(args) {
		this.httpLogs.push(this.parseLogEntry(Scratch.Cast.toString(args.ENTRY)));
	}
	clearHttpLogs() {
		this.httpLogs.length = 0;
	}
	httpLogViewerHtml() {
		return this.renderLogViewer(this.httpLogs);
	}
	httpLogViewerHtmlFromJson(args) {
		return this.renderLogViewer(this.parseLogArray(Scratch.Cast.toString(args.LOGS)));
	}
	newMarkdownDocument() {
		const handle = this.nextHandle();
		this.markdownBuilders.set(handle, []);
		return handle;
	}
	markdownHeading(args) {
		const handle = this.ensureMarkdownHandle(args.DOC);
		const level = Math.min(6, Math.max(1, Math.trunc(Scratch.Cast.toNumber(args.LEVEL))));
		this.markdownBuilders.get(handle)?.push(`${"#".repeat(level)} ${escapeMarkdownLine(Scratch.Cast.toString(args.TEXT))}`);
		return handle;
	}
	markdownParagraph(args) {
		const handle = this.ensureMarkdownHandle(args.DOC);
		this.markdownBuilders.get(handle)?.push(escapeMarkdownParagraph(Scratch.Cast.toString(args.TEXT)));
		return handle;
	}
	markdownBullet(args) {
		const handle = this.ensureMarkdownHandle(args.DOC);
		this.markdownBuilders.get(handle)?.push(`- ${escapeMarkdownLine(Scratch.Cast.toString(args.TEXT))}`);
		return handle;
	}
	markdownCodeBlock(args) {
		const handle = this.ensureMarkdownHandle(args.DOC);
		const language = Scratch.Cast.toString(args.LANG).trim();
		const safeLanguage = VALID_MARKDOWN_LANGUAGE.test(language) ? language : "";
		const code = Scratch.Cast.toString(args.CODE).replace(/```/g, "`\\`\\`");
		this.markdownBuilders.get(handle)?.push(`\`\`\`${safeLanguage}\n${code}\n\`\`\``);
		return handle;
	}
	renderMarkdown(args) {
		return this.markdownBuilders.get(Scratch.Cast.toString(args.DOC))?.join("\n\n") ?? "";
	}
	newHtmlElement(args) {
		return this.html.element(Scratch.Cast.toString(args.TAG));
	}
	htmlText(args) {
		return this.html.text(Scratch.Cast.toString(args.TEXT));
	}
	htmlSetAttribute(args) {
		return this.html.setAttribute(Scratch.Cast.toString(args.NODE), Scratch.Cast.toString(args.NAME), Scratch.Cast.toString(args.VALUE));
	}
	htmlAppendChild(args) {
		return this.html.append(Scratch.Cast.toString(args.PARENT), Scratch.Cast.toString(args.CHILD));
	}
	renderHtml(args) {
		return this.html.render(Scratch.Cast.toString(args.NODE));
	}
	renderHtmlDocument(args) {
		return this.html.document(Scratch.Cast.toString(args.TITLE), Scratch.Cast.toString(args.BODY));
	}
	stringifyMessage(message) {
		if (typeof message === "string") return message;
		if (message instanceof ArrayBuffer) return new TextDecoder().decode(message);
		return String(message);
	}
	receiveBridgeMessage(message) {
		try {
			const parsed = JSON.parse(message);
			if (parsed.type === "request" && typeof parsed.id === "string") this.acceptBridgeRequest(parsed);
		} catch {
			return;
		}
	}
	acceptBridgeRequest(request) {
		const normalizedRequest = {
			...request,
			headers: normalizeHeaderRecord(request.headers),
			query: normalizeValueRecord(request.query),
			pathParams: normalizePathParams(request.pathParams)
		};
		const auth = normalizeAuthContext(request.auth);
		if (auth) normalizedRequest.auth = auth;
		const timeoutMs = request.timeoutMs;
		this.requestContexts.set(request.id, {
			request: normalizedRequest,
			response: {
				status: 200,
				headers: {},
				body: { kind: "empty" },
				completed: false
			},
			handlerVariables: /* @__PURE__ */ new Map(),
			expiry: setTimeout(() => this.expireRequest(request.id, timeoutMs !== void 0), timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS)
		});
		this.waitingRequestIds.push(request.id);
		this.serveNextRequest();
	}
	currentContext(util) {
		const selected = util?.thread && this.threadRequests.get(util.thread);
		if (selected) {
			const context = this.requestContexts.get(selected.id);
			if (context || selected.startedByHat) return context;
		}
		return this.requestContexts.get(this.currentRequestContextId);
	}
	mutableCurrentContext(util) {
		const context = this.currentContext(util);
		return context && !context.response.completed ? context : void 0;
	}
	completeResponse(context) {
		if (context.response.completed) return;
		context.response.completed = true;
		const message = {
			type: "response",
			id: context.request.id,
			status: context.response.status,
			headers: context.response.headers,
			body: context.response.body
		};
		this.socket?.send(JSON.stringify(message));
		this.forgetRequest(context.request.id);
		this.scheduleHandlerCheck(0);
	}
	scheduleHandlerCheck(delayMs) {
		if (this.handlerCheck !== null) clearTimeout(this.handlerCheck);
		this.handlerCheck = setTimeout(() => this.serveNextRequest(), delayMs);
	}
	/** Starts the oldest waiting request once the scripts of the previous one have finished. */
	serveNextRequest() {
		if (this.handlerCheck !== null) {
			clearTimeout(this.handlerCheck);
			this.handlerCheck = null;
		}
		const active = this.activeRequest;
		if (active) {
			const context = this.requestContexts.get(active.id);
			if (active.threads.some((thread) => thread.status !== THREAD_DONE)) {
				this.scheduleHandlerCheck(HANDLER_CHECK_INTERVAL_MS);
				return;
			}
			if (context) {
				if (active.threads.length === 0) return;
				context.response.status = 404;
				context.response.headers = { "content-type": ["application/json; charset=utf-8"] };
				context.response.body = {
					kind: "text",
					text: JSON.stringify({ error: "not_handled" })
				};
				this.completeResponse(context);
				return;
			}
			this.activeRequest = null;
		}
		const id = this.waitingRequestIds.shift();
		if (id === void 0) return;
		this.currentRequestContextId = id;
		this.startingRequestId = id;
		let threads = [];
		try {
			threads = this.startHandlers(id);
		} finally {
			this.startingRequestId = "";
		}
		this.activeRequest = {
			id,
			threads
		};
		if (threads.length > 0) this.scheduleHandlerCheck(HANDLER_CHECK_INTERVAL_MS);
	}
	/** Starts the route hat that fits the request best. Without one, starts every hat that takes all requests. */
	startHandlers(id) {
		const startHats = (opcode) => Scratch.vm?.runtime?.startHats?.(opcode) ?? [];
		const context = this.requestContexts.get(id);
		if (!context) return [];
		const search = {
			request: context.request,
			best: null
		};
		let candidates;
		this.routeSearch = search;
		try {
			candidates = startHats(HTTP_ROUTE_HAT_OPCODE);
		} finally {
			this.routeSearch = null;
		}
		if (search.best) {
			context.request.pathParams = {
				...context.request.pathParams,
				...search.best.parameters
			};
			this.startingRouteScript = search.best.script;
			try {
				return startHats(HTTP_ROUTE_HAT_OPCODE);
			} finally {
				this.startingRouteScript = "";
			}
		}
		const threads = startHats(HTTP_REQUEST_HAT_OPCODE);
		return threads.length > 0 ? threads : candidates;
	}
	/**
	* Gives up on a request that the server has stopped waiting for, so that it does not hold up the others.
	* When the server did not say how long it waits, the request can still be answered.
	*/
	expireRequest(id, serverGaveUp) {
		if (serverGaveUp) this.forgetRequest(id);
		else this.stopWaitingFor(id);
		if (this.activeRequest?.id === id) this.activeRequest = null;
		this.serveNextRequest();
	}
	forgetRequest(id) {
		const context = this.requestContexts.get(id);
		if (!context) return;
		clearTimeout(context.expiry);
		this.requestContexts.delete(id);
		this.stopWaitingFor(id);
		if (this.currentRequestContextId === id) this.currentRequestContextId = this.activeRequest?.id ?? "";
	}
	stopWaitingFor(id) {
		const index = this.waitingRequestIds.indexOf(id);
		if (index >= 0) this.waitingRequestIds.splice(index, 1);
	}
	dropRequests() {
		for (const context of this.requestContexts.values()) clearTimeout(context.expiry);
		if (this.handlerCheck !== null) clearTimeout(this.handlerCheck);
		this.requestContexts.clear();
		this.waitingRequestIds.length = 0;
		this.activeRequest = null;
		this.handlerCheck = null;
		this.currentRequestContextId = "";
	}
	recordLogMessage(message) {
		const parsed = this.parseLogEntry(message);
		if (isLogLike(parsed)) this.httpLogs.push(parsed);
	}
	parseLogEntry(value) {
		try {
			return JSON.parse(value);
		} catch {
			return { message: value };
		}
	}
	parseLogArray(value) {
		const parsed = this.parseLogEntry(value);
		return Array.isArray(parsed) ? parsed : [parsed];
	}
	renderLogViewer(logs) {
		return `<!doctype html><html><head><meta charset="utf-8"><title>HTTP Logs</title><style>
body{margin:0;font:13px ui-monospace,SFMono-Regular,Menlo,monospace;background:#0f172a;color:#e5e7eb}
header{height:44px;display:flex;align-items:center;padding:0 16px;background:#111827;border-bottom:1px solid #334155}
#viewport{height:calc(100vh - 45px);overflow:auto;position:relative}
#spacer{width:1px}.row{position:absolute;left:0;right:0;height:32px;display:grid;grid-template-columns:72px 84px 1fr;gap:10px;align-items:center;padding:0 12px;border-bottom:1px solid #1f2937;box-sizing:border-box;white-space:nowrap}
.status{color:#93c5fd}.method{color:#86efac}.path{overflow:hidden;text-overflow:ellipsis}
</style></head><body><header>HTTP logs <span id="count"></span></header><div id="viewport"><div id="spacer"></div><div id="rows"></div></div><script>
const logs=${JSON.stringify(logs).replace(/</g, "\\u003c")};const rowHeight=32;const viewport=document.getElementById('viewport');const spacer=document.getElementById('spacer');const rows=document.getElementById('rows');document.getElementById('count').textContent='('+logs.length+')';spacer.style.height=(logs.length*rowHeight)+'px';
function text(v){return v==null?'':String(v)}function render(){const top=viewport.scrollTop;const first=Math.max(0,Math.floor(top/rowHeight)-8);const visible=Math.ceil(viewport.clientHeight/rowHeight)+16;const last=Math.min(logs.length,first+visible);let html='';for(let i=first;i<last;i++){const log=logs[i]||{};const method=text(log.method||log.event||'LOG');const status=text(log.status||'');const path=text(log.path||log.resourceName||log.message||JSON.stringify(log));html+='<div class="row" style="transform:translateY('+(i*rowHeight)+'px)"><span class="method">'+escapeHtml(method)+'</span><span class="status">'+escapeHtml(status)+'</span><span class="path">'+escapeHtml(path)+'</span></div>'}rows.innerHTML=html}
function escapeHtml(value){return value.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}viewport.addEventListener('scroll',render);render();
<\/script></body></html>`;
	}
	ensureMarkdownHandle(value) {
		const handle = Scratch.Cast.toString(value);
		if (this.markdownBuilders.has(handle)) return handle;
		return this.newMarkdownDocument();
	}
	nextHandle() {
		const handle = `md:${this.nextHandleId}`;
		this.nextHandleId += 1;
		return handle;
	}
	toScratchBlock(block) {
		return {
			opcode: block.opcode,
			blockType: Scratch.BlockType[block.blockType],
			text: Scratch.translate(block.text),
			...block.blockType === "HAT" ? {
				isEdgeActivated: false,
				shouldRestartExistingThreads: true
			} : {},
			arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, argument]) => [name, {
				type: Scratch.ArgumentType[argument.type],
				defaultValue: argument.defaultValue,
				...argument.menu === void 0 ? {} : { menu: argument.menu }
			}]))
		};
	}
};
/** A sprite comes before its clones: they have the same scripts, and one answer is enough. */
function isBetterMatch(found, best) {
	const difference = compareHttpRoutes(found.route, best.route);
	return difference < 0 || difference === 0 && found.original && !best.original;
}
function isLogLike(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function normalizeHeaderRecord(headers) {
	const normalized = {};
	for (const [name, values] of Object.entries(headers ?? {})) normalized[normalizeHeaderName(name)] = values.map((value) => String(value));
	return normalized;
}
function normalizeValueRecord(values) {
	const normalized = {};
	for (const [name, items] of Object.entries(values ?? {})) normalized[name] = items.map((value) => String(value));
	return normalized;
}
function normalizePathParams(values) {
	const normalized = {};
	for (const [name, value] of Object.entries(values ?? {})) normalized[name] = String(value);
	return normalized;
}
function normalizeAuthContext(auth) {
	if (typeof auth !== "object" || auth === null || Array.isArray(auth)) return void 0;
	const type = typeof auth.type === "string" ? auth.type : "";
	if (!type) return void 0;
	const normalized = { type };
	if (typeof auth.username === "string") normalized.username = auth.username;
	if (typeof auth.provider === "string") normalized.provider = auth.provider;
	if (isPlainRecord(auth.profile)) normalized.profile = normalizeProfile(auth.profile);
	return normalized;
}
function normalizeProfile(profile) {
	return JSON.parse(JSON.stringify(profile));
}
function readProfileField(profile, path) {
	if (!profile) return void 0;
	const segments = path.split(".").map((segment) => segment.trim()).filter(Boolean);
	if (segments.length === 0) return void 0;
	let value = profile;
	for (const segment of segments) {
		if (!isPlainRecord(value)) return void 0;
		value = value[segment];
	}
	return value;
}
function stringifyProfileValue(value) {
	if (value === void 0 || value === null) return "";
	if (typeof value === "string") return value;
	if (typeof value === "number" || typeof value === "boolean") return String(value);
	return JSON.stringify(value);
}
function firstString(...values) {
	return values.find((value) => typeof value === "string") ?? "";
}
function isPlainRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function escapeMarkdownLine(value) {
	return value.replace(/\\/g, "\\\\").replace(/([`*_#[\]])/g, "\\$1").replace(/\r?\n/g, " ");
}
function escapeMarkdownParagraph(value) {
	return value.replace(/\\/g, "\\\\").replace(/([`*_#[\]])/g, "\\$1");
}
//#endregion
//#region src/index.ts
if (extensionConfig.unsandboxed && !Scratch.extensions.unsandboxed) throw new Error(`${extensionConfig.name} must run unsandboxed.`);
Scratch.extensions.register(new TurboWarpHttpServerExtension());
//#endregion

})(Scratch);
