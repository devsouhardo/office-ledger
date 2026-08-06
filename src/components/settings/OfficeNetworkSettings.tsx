"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  Info,
  Power,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Wifi,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { InlineAlert, SectionCard, StatCard } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type OfficeNetwork = {
  id: string;
  label: string;
  networkCidr: string;
  networkMasked: string;
  source: "current_ip" | "manual";
  status: "active" | "disabled" | "deleted";
  note?: string;
  createdAt?: string;
  updatedAt?: string;
  lastVerifiedAt?: string | null;
  lastVerifiedIp?: string | null;
  lastVerifiedIpMasked?: string | null;
};

type IpCandidate = {
  header: string;
  ip: string;
  ipMasked: string | null;
  kind: string;
  usable: boolean;
};

type NetworkStatus = {
  isConfigured: boolean;
  hasActiveOfficeNetwork: boolean;
  officeNetworkCheckinEnabled: boolean;
  isOnApprovedOfficeNetwork: boolean;
  officeCheckInAvailable: boolean;
  remoteCheckInAvailable: boolean;
  remoteWorkAllowed: boolean;
  currentIpMasked: string | null;
  matchedNetworkLabel: string | null;
  matchedNetworkId: string | null;
  message: string;
  diagnostics?: {
    usedIp: string | null;
    usedIpMasked: string | null;
    sourceHeader: string | null;
    ipKind: string;
    usable: boolean;
    message: string;
    candidates: IpCandidate[];
  };
};

function formatDate(value?: string | null) {
  if (!value) return "Never";
  return new Date(value).toLocaleString();
}

function connectionLabel(status?: NetworkStatus | null) {
  if (!status) return "Checking";
  if (!status.officeNetworkCheckinEnabled) return "Open";
  if (status.officeCheckInAvailable) return "Approved";
  if (status.diagnostics?.usable) return "Not approved";
  return "Not usable";
}

function connectionTone(status?: NetworkStatus | null) {
  if (!status) return "slate" as const;
  if (!status.officeNetworkCheckinEnabled) return "amber" as const;
  if (!status.diagnostics?.usable) return "amber" as const;
  return status.officeCheckInAvailable ? ("success" as const) : ("rose" as const);
}

export function OfficeNetworkSettings() {
  const [networks, setNetworks] = useState<OfficeNetwork[]>([]);
  const [status, setStatus] = useState<NetworkStatus | null>(null);
  const [label, setLabel] = useState("Main Office WiFi");
  const [manualLabel, setManualLabel] = useState("Backup office internet");
  const [manualNetwork, setManualNetwork] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    tone: "success" | "danger" | "warning" | "info";
    text: string;
  } | null>(null);

  const activeCount = networks.filter((network) => network.status === "active").length;
  const diagnostics = status?.diagnostics;
  const protectionEnabled = Boolean(status?.officeNetworkCheckinEnabled);
  const canAddCurrent = Boolean(diagnostics?.usable);

  const loadNetworks = useCallback(async () => {
    const response = await fetch("/api/office-networks", { cache: "no-store" });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || "Failed to load office networks.");
    setNetworks(data.networks ?? []);
    setStatus(data.status ?? null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/office-networks", { cache: "no-store" });
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.error || "Failed to load office networks.");
        if (!cancelled) {
          setNetworks(data.networks ?? []);
          setStatus(data.status ?? null);
        }
      } catch (error) {
        if (!cancelled)
          setMessage({
            tone: "danger",
            text: error instanceof Error ? error.message : "Failed to load office networks.",
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const runAction = async (key: string, action: () => Promise<string>) => {
    setBusy(key);
    setMessage(null);
    try {
      const text = await action();
      setMessage({ tone: "success", text });
      try {
        await loadNetworks();
      } catch {
        setMessage({
          tone: "warning",
          text: `${text} (list may be out of date — refresh to confirm)`,
        });
      }
    } catch (error) {
      setMessage({
        tone: "danger",
        text: error instanceof Error ? error.message : "Action failed.",
      });
    } finally {
      setBusy(null);
    }
  };

  const updatePolicy = (enabled: boolean) => {
    if (
      !enabled &&
      !window.confirm(
        "Turn off office network protection? Employees will be able to check in from any internet connection.",
      )
    )
      return;

    void runAction(enabled ? "policy-enable" : "policy-disable", async () => {
      const response = await fetch("/api/office-networks/policy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ officeNetworkCheckinEnabled: enabled, confirmed: !enabled }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(data?.error || "Failed to update office network protection.");
      return enabled
        ? "Office network protection turned on."
        : "Office network protection turned off.";
    });
  };

  const addCurrentNetwork = () =>
    runAction("add-current", async () => {
      const response = await fetch("/api/office-networks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "current_ip", label: label.trim() || "Office WiFi" }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to add this office network.");
      return "Office network added successfully.";
    });

  const addManualNetwork = () =>
    runAction("add-manual", async () => {
      const response = await fetch("/api/office-networks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual",
          label: manualLabel.trim() || "Manual office network",
          networkCidr: manualNetwork.trim(),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to add manual office network.");
      setManualNetwork("");
      return "Manual office network added successfully.";
    });

  const updateNetwork = (
    networkId: string,
    action: "enable" | "disable" | "replace_with_current_ip",
  ) =>
    runAction(`${action}-${networkId}`, async () => {
      const response = await fetch(`/api/office-networks/${networkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to update office network.");
      if (action === "replace_with_current_ip")
        return "Office network replaced with the current public IP.";
      return action === "enable" ? "Office network enabled." : "Office network disabled.";
    });

  const deleteNetwork = (networkId: string) => {
    if (
      !window.confirm(
        "Remove this office network? Employees will not be able to office check-in from it anymore.",
      )
    )
      return;
    void runAction(`delete-${networkId}`, async () => {
      const response = await fetch(`/api/office-networks/${networkId}`, { method: "DELETE" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to remove office network.");
      return "Office network removed.";
    });
  };

  return (
    <div className="space-y-5">
      <SectionCard
        title="Office Network Security"
        description="Control whether office check-in is restricted to approved office internet connections."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() =>
              void runAction("refresh", async () => {
                await loadNetworks();
                return "Connection checked.";
              })
            }
          >
            <RefreshCw className={cn("h-3.5 w-3.5", busy === "refresh" && "animate-spin")} />
            Test connection
          </Button>
        }
      >
        <div className="grid gap-3 md:grid-cols-3">
          <StatCard
            label="Protection"
            value={protectionEnabled ? "Enabled" : "Disabled"}
            icon={protectionEnabled ? ShieldCheck : ShieldOff}
            tone={protectionEnabled ? "success" : "rose"}
          />
          <StatCard label="Active networks" value={String(activeCount)} icon={Wifi} tone="sky" />
          <StatCard
            label="Current connection"
            value={connectionLabel(status)}
            icon={status?.officeCheckInAvailable ? CheckCircle2 : AlertTriangle}
            tone={connectionTone(status)}
          />
        </div>

        <Card className="mt-4">
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-col gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/20 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[var(--color-foreground)]">
                  Office Network Check-in Protection
                </p>
                <p className="text-sm text-[var(--color-muted-foreground)]">
                  When enabled, office check-in works only from active approved networks listed
                  below.
                </p>
              </div>
              <Button
                type="button"
                variant={protectionEnabled ? "outline" : "default"}
                disabled={busy !== null || (!protectionEnabled && activeCount < 1)}
                onClick={() => void updatePolicy(!protectionEnabled)}
                title={
                  !protectionEnabled && activeCount < 1
                    ? "Add at least one active network before turning protection on."
                    : undefined
                }
              >
                <Power className="h-3.5 w-3.5" />
                {busy === "policy-enable" || busy === "policy-disable"
                  ? "Updating..."
                  : protectionEnabled
                    ? "Turn off protection"
                    : "Turn on protection"}
              </Button>
            </div>

            {!protectionEnabled ? (
              <InlineAlert tone="danger">
                Office network protection is turned off. Employees and regular managers can
                currently check in from any internet connection. Turn it on to restrict office
                check-ins to approved office networks.
              </InlineAlert>
            ) : null}

            {protectionEnabled && activeCount < 1 ? (
              <InlineAlert tone="warning">
                Add at least one approved office network to keep protection working correctly.
              </InlineAlert>
            ) : null}

            {message ? <InlineAlert tone={message.tone}>{message.text}</InlineAlert> : null}
          </CardContent>
        </Card>
      </SectionCard>

      <SectionCard
        title="Approved networks"
        description="Employees and regular managers can office check-in from active networks only when protection is turned on."
      >
        {networks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-muted)]/20 py-8 text-center text-sm text-[var(--color-muted-foreground)]">
            No approved office networks yet. Add the current office network below.
          </div>
        ) : (
          <div className="space-y-3">
            {networks.map((network) => {
              const isActive = network.status === "active";
              const removingLastActive = protectionEnabled && isActive && activeCount <= 1;
              return (
                <div
                  key={network.id}
                  className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-[var(--color-foreground)]">
                          {network.label}
                        </p>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-xs font-semibold",
                            isActive
                              ? "bg-[var(--color-success-muted)] text-[var(--color-success-text)]"
                              : "bg-[var(--color-muted)] text-[var(--color-muted-foreground)]",
                          )}
                        >
                          {network.status}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--color-muted-foreground)]">
                        Saved network:{" "}
                        <span className="font-mono text-[var(--color-foreground)]">
                          {network.networkCidr}
                        </span>
                      </p>
                      <p className="text-xs text-[var(--color-muted-foreground)]">
                        Last verified IP: {network.lastVerifiedIp ?? "Not verified yet"}
                      </p>
                      <p className="text-xs text-[var(--color-muted-foreground)]">
                        Added by{" "}
                        {network.source === "current_ip" ? "current connection" : "manual entry"},
                        verified {formatDate(network.lastVerifiedAt)}
                      </p>
                      {removingLastActive ? (
                        <p className="text-xs font-medium text-[var(--color-warning-text)]">
                          Turn protection off or add another network before removing this last
                          active network.
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2 lg:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!canAddCurrent || busy !== null}
                        onClick={() => void updateNetwork(network.id, "replace_with_current_ip")}
                      >
                        Replace with current IP
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy !== null || removingLastActive}
                        title={
                          removingLastActive
                            ? "Cannot disable the last active network while protection is enabled."
                            : undefined
                        }
                        onClick={() =>
                          void updateNetwork(network.id, isActive ? "disable" : "enable")
                        }
                      >
                        {isActive ? "Disable" : "Enable"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={busy !== null || removingLastActive}
                        title={
                          removingLastActive
                            ? "Cannot remove the last active network while protection is enabled."
                            : "Remove network"
                        }
                        onClick={() => deleteNetwork(network.id)}
                        aria-label={`Remove ${network.label}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Add current office network"
        description="Connect this device to the physical office WiFi, then save the current public internet connection."
      >
        <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="office-network-label">Network name</Label>
            <Input
              id="office-network-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="Main Office WiFi"
            />
            <p className="text-xs text-[var(--color-muted-foreground)]">
              Detected IP: {diagnostics?.usedIp ?? "Not detected"} from{" "}
              {diagnostics?.sourceHeader ?? "no forwarded header"}
            </p>
          </div>
          <Button
            type="button"
            disabled={!canAddCurrent || busy !== null}
            onClick={() => void addCurrentNetwork()}
          >
            <Wifi className="h-3.5 w-3.5" />
            Add this office network
          </Button>
        </div>
        {!canAddCurrent ? (
          <div className="mt-3">
            <InlineAlert tone="warning">
              The backend cannot see a public office IP from this request. On localhost this is
              expected. On Vercel, connect to the office WiFi and reload this page.
            </InlineAlert>
          </div>
        ) : null}
      </SectionCard>

      <SectionCard
        title="Advanced manual network"
        description="Use this only when your ISP or IT team gives you a static public IP or IP range."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowAdvanced((value) => !value)}
          >
            {showAdvanced ? "Hide advanced" : "Show advanced"}
          </Button>
        }
      >
        {showAdvanced ? (
          <div className="grid gap-3 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="manual-network-label">Network name</Label>
              <Input
                id="manual-network-label"
                value={manualLabel}
                onChange={(event) => setManualLabel(event.target.value)}
                placeholder="Backup office internet"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="manual-network-cidr">Public IP or CIDR</Label>
              <Input
                id="manual-network-cidr"
                value={manualNetwork}
                onChange={(event) => setManualNetwork(event.target.value)}
                placeholder="103.25.47.10/32"
              />
            </div>
            <Button
              type="button"
              disabled={!manualNetwork.trim() || busy !== null}
              onClick={() => void addManualNetwork()}
            >
              Add manually
            </Button>
          </div>
        ) : (
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Most owners should use Add current office network instead of manual entry.
          </p>
        )}
      </SectionCard>

      <SectionCard
        title="Connection diagnostics"
        description="Owner-only diagnostics showing which IP the backend uses for matching."
      >
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/20 p-3">
          <div className="grid gap-3 text-xs md:grid-cols-3">
            <div>
              <span className="block uppercase tracking-wider text-[var(--color-muted-foreground)]">
                Used IP
              </span>
              <span className="font-mono text-[var(--color-foreground)]">
                {diagnostics?.usedIp ?? "Not detected"}
              </span>
            </div>
            <div>
              <span className="block uppercase tracking-wider text-[var(--color-muted-foreground)]">
                Source header
              </span>
              <span className="font-mono text-[var(--color-foreground)]">
                {diagnostics?.sourceHeader ?? "None"}
              </span>
            </div>
            <div>
              <span className="block uppercase tracking-wider text-[var(--color-muted-foreground)]">
                IP type
              </span>
              <span className="text-[var(--color-foreground)]">
                {diagnostics?.ipKind ?? "Unknown"}
              </span>
            </div>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-[var(--color-muted-foreground)]">
                  <th className="py-2 pr-3">Used</th>
                  <th className="py-2 pr-3">Header</th>
                  <th className="py-2 pr-3">Detected IP</th>
                  <th className="py-2 pr-3">Type</th>
                </tr>
              </thead>
              <tbody>
                {(diagnostics?.candidates ?? []).length > 0 ? (
                  diagnostics?.candidates.map((candidate, index) => (
                    <tr
                      key={`${candidate.header}-${candidate.ip}-${index}`}
                      className="border-b border-[var(--color-border)]/70 last:border-0"
                    >
                      <td className="py-2 pr-3">
                        {candidate.ip === diagnostics?.usedIp ? "Yes" : "No"}
                      </td>
                      <td className="py-2 pr-3 font-mono">{candidate.header}</td>
                      <td className="py-2 pr-3 font-mono">{candidate.ip}</td>
                      <td className="py-2 pr-3">{candidate.kind}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      className="py-4 text-center text-[var(--color-muted-foreground)]"
                      colSpan={4}
                    >
                      No IP candidates detected.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Important notes about office internet IP"
        description="Read this before turning the feature on for everyone."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowHelp((value) => !value)}
          >
            <ChevronDown
              className={cn("h-3.5 w-3.5 transition-transform", showHelp && "rotate-180")}
            />
            {showHelp ? "Hide notes" : "Show notes"}
          </Button>
        }
      >
        {showHelp ? (
          <div className="space-y-3 text-sm text-[var(--color-muted-foreground)]">
            <div className="flex gap-2 rounded-lg border border-[var(--color-info-border)] bg-[var(--color-info-surface)] p-3 text-[var(--color-info-text)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                This feature uses your office internet public IP address, not the WiFi name. The
                browser cannot reliably read the WiFi name.
              </p>
            </div>
            <div className="flex gap-2 rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-surface)] p-3 text-[var(--color-warning-text)]">
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                If your ISP changes the public IP, employees may be blocked until the owner updates
                the saved network. For best reliability, use a static IP from your ISP. If the IP
                changes, connect to office WiFi and use Replace with current IP.
              </p>
            </div>
            <p>
              Do not add VPN, cloud server, or public proxy IPs unless you intentionally want those
              connections to count as office check-ins.
            </p>
          </div>
        ) : (
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Office internet IPs can change depending on the ISP. Open this note for reliability
            guidance.
          </p>
        )}
      </SectionCard>
    </div>
  );
}
