"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSafeReplayAgent = createSafeReplayAgent;
const node_dns_1 = require("node:dns");
const node_net_1 = require("node:net");
const undici_1 = require("undici");
const ipaddr_js_1 = __importDefault(require("ipaddr.js"));
// Reject every address not classified as public unicast.
// ipaddr.process() converts IPv4-mapped IPv6 into IPv4.
function isPublicIp(ip) {
    try {
        return ipaddr_js_1.default.process(ip).range() === "unicast";
    }
    catch {
        return false;
    }
}
function createSafeReplayAgent(rawUrl) {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol)) {
        throw new Error("Only HTTP/HTTPS URLs are allowed");
    }
    if (url.username || url.password) {
        throw new Error("URL credentials are not allowed");
    }
    // URL.hostname includes brackets for IPv6 literals.
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    if (hostname === "localhost" ||
        hostname.endsWith(".localhost") ||
        hostname.endsWith(".local")) {
        throw new Error("Local hostnames are not allowed");
    }
    // IP literals bypass DNS lookup, so validate them here.
    if ((0, node_net_1.isIP)(hostname) && !isPublicIp(hostname)) {
        throw new Error("Private or reserved IP addresses are not allowed");
    }
    return new undici_1.Agent({
        connect: {
            autoSelectFamily: false,
            lookup(host, _options, callback) {
                (0, node_dns_1.lookup)(host, { all: true, verbatim: true }, (err, addresses) => {
                    if (err)
                        return callback(err, "", 0);
                    // Reject the hostname if ANY resolved address is unsafe.
                    if (addresses.length === 0 ||
                        addresses.some((item) => !isPublicIp(item.address))) {
                        return callback(new Error("Unsafe DNS destination"), "", 0);
                    }
                    // This exact validated IP is used for the connection.
                    const chosen = addresses.find((item) => item.family === 4) ??
                        addresses[0];
                    callback(null, chosen.address, chosen.family);
                });
            },
        },
    });
}
