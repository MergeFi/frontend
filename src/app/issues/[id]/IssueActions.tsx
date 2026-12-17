"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { WalletGatedAction } from "@/components/wallet/WalletGatedAction";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { apiPost, ApiRequestError } from "@/lib/api";
import { formatCurrency, generateIdempotencyKey } from "@/lib/utils";
import { ClaimButton } from "@/components/bounty/ClaimButton";
import type { Bounty } from "@/types";

/** Status label for the disabled trailing action chip (#1088). */
function StatusChipLabel({ status }: { status: Bounty["status"] }) {
  const label =
    status === "paid"
      ? "Payout complete"
      : status === "in_review"
        ? "Awaiting PR merge"
        : status === "merged"
          ? "Payout pending"
          : status === "release_failed"
            ? "Payout failed — contact support"
            : "No action available";
  return (
    <Button size="lg" variant="outline" disabled>
      {label}
    </Button>
  );
}

export function IssueActions({ bounty }: { bounty: Bounty }) {
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [fundKey, setFundKey] = useState(() => generateIdempotencyKey());
  const [refundKey, setRefundKey] = useState(() => generateIdempotencyKey());

  const isSponsor = !!user && !!bounty.sponsorId && user.id === bounty.sponsorId;

  const fail = (err: unknown) => {
    const msg = err instanceof ApiRequestError ? err.message : "Something went wrong.";
    setError(msg);
    toast("error", msg);
  };

  const handleFund = async (walletAddress: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiPost(`/bounties/${bounty.id}/fund`, {
        funderAddress: walletAddress,
        idempotencyKey: fundKey,
      });
      setNotice("Escrow funded on-chain. This bounty is now open for claims.");
      toast("success", "Escrow funded on-chain. This bounty is now open for claims.");
      setFundKey(generateIdempotencyKey());
      router.refresh();
    } catch (err) {
      fail(err);
      throw err;
    }
  };

  const handleClaimSuccess = () => {
    setNotice("You've claimed this issue. Open a pull request to get started.");
    router.refresh();
  };

  const handleRefund = async () => {
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      await apiPost(`/bounties/${bounty.id}/refund`, {
        idempotencyKey: refundKey,
      });
      setNotice("Escrowed funds were refunded to the sponsor.");
      toast("success", "Escrowed funds were refunded to the sponsor.");
      setRefundKey(generateIdempotencyKey());
      router.refresh();
    } catch (err) {
      fail(err);
    } finally {
      setPending(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className="mt-10">
      <div className="flex flex-wrap gap-3">
        {bounty.status === "open" && isSponsor && (
          <WalletGatedAction onAction={handleFund}>
            Fund this bounty
          </WalletGatedAction>
        )}
        {bounty.status === "open" && !isSponsor && (
          <Button size="lg" variant="outline" disabled>
            Awaiting sponsor funding
          </Button>
        )}
        {bounty.status === "funded" && (
          <ClaimButton
            bountyId={bounty.id}
            fallbackBounty={bounty}
            onClaimSuccess={handleClaimSuccess}
          />
        )}
        {isSponsor && (bounty.status === "funded" || bounty.status === "claimed") && (
          <Button size="lg" variant="outline" onClick={() => setConfirmOpen(true)} loading={pending}>
            Refund sponsor
          </Button>
        )}
        {isSponsor && bounty.status === "expired" && (
          <Button size="lg" variant="outline" onClick={() => setConfirmOpen(true)} loading={pending}>
            Refund sponsor (deadline passed)
          </Button>
        )}
        {["in_review", "merged", "release_failed", "paid", "refunded"].includes(bounty.status) && (
          <StatusChipLabel status={bounty.status} />
        )}
        {bounty.status === "expired" && !isSponsor && (
          <Button size="lg" variant="outline" disabled>
            Deadline passed
          </Button>
        )}
      </div>
      <p role="status" aria-live="polite" className="mt-3 text-sm text-emerald-600 dark:text-emerald-400">
        {notice ?? ''}
      </p>
      <p role="alert" aria-live="assertive" className="mt-3 text-sm text-rose-600">
        {error ?? ''}
      </p>
      <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
        Funding and claiming write to the live mergefi-backend API. Merge
        detection and payout release happen automatically via GitHub
        webhooks once a linked pull request is merged.
      </p>
      <ConfirmDialog
        open={confirmOpen}
        title="Refund this bounty?"
        description={`This will return ${formatCurrency(bounty.reward, bounty.asset)} to the sponsor and cannot be undone.`}
        confirmLabel="Refund"
        onConfirm={handleRefund}
        onCancel={() => setConfirmOpen(false)}
        loading={pending}
      />
    </div>
  );
}