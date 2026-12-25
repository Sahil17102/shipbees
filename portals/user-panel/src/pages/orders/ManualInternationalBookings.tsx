import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import {
  cancelManualInternationalBooking,
  getManualInternationalLabel,
  listManualInternationalBookings,
  submitManualInternationalBooking,
} from "../../api/manualInternationalBooking";

const labels: Record<string, string> = {
  pending_admin_review: "Pending admin review",
  needs_correction: "Correction required",
  rejected: "Rejected",
  awb_attached: "AWB & label attached",
  financial_approved: "Awaiting final confirmation",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};
const colors: Record<
  string,
  "default" | "warning" | "error" | "info" | "success"
> = {
  pending_admin_review: "warning",
  needs_correction: "error",
  rejected: "error",
  awb_attached: "info",
  financial_approved: "info",
  confirmed: "success",
  cancelled: "default",
};

export default function ManualInternationalBookings() {
  const [items, setItems] = useState<any[]>([]);
  const [orderId, setOrderId] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const load = async () => {
    try {
      setItems(await listManualInternationalBookings());
      setBackendAvailable(true);
    } catch (e: any) {
      if (e.response?.status === 404) {
        setBackendAvailable(false);
        setItems([]);
      }
      setMessage({
        type: "error",
        text:
          e.response?.status === 404
            ? "Manual booking is temporarily unavailable because this API release does not support it yet. Your order and wallet have not been changed."
            : e.response?.data?.message || "Unable to load requests",
      });
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const submit = async () => {
    if (backendAvailable !== true) return;
    setMessage(null);
    try {
      await submitManualInternationalBooking(orderId.trim(), note);
      setOrderId("");
      setNote("");
      setMessage({
        type: "success",
        text: "Request submitted. No wallet amount has been deducted.",
      });
      await load();
    } catch (e: any) {
      setMessage({
        type: "error",
        text: e.response?.data?.message || "Unable to submit request",
      });
    }
  };
  const download = async (id: string) => {
    if (backendAvailable !== true) return;
    try {
      const result = await getManualInternationalLabel(id);
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (e: any) {
      setMessage({
        type: "error",
        text: e.response?.data?.message || "Label is not available",
      });
    }
  };
  const cancel = async (id: string) => {
    if (backendAvailable !== true) return;
    const reason = window.prompt("Reason for canceling this request?")?.trim();
    if (!reason || reason.length < 5) return;
    try {
      await cancelManualInternationalBooking(id, reason);
      setMessage({ type: "success", text: "Request canceled." });
      await load();
    } catch (e: any) {
      setMessage({
        type: "error",
        text: e.response?.data?.message || "Unable to cancel request",
      });
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400, mx: "auto" }}>
      <Stack spacing={1} mb={3}>
        <Typography variant="h4" fontWeight={800}>
          Manual International Booking
        </Typography>
        <Typography color="text.secondary">
          Submit an existing international order for assisted booking. Your
          wallet is charged only after AWB, label and financial approval are
          verified.
        </Typography>
      </Stack>
      {message && (
        <Alert severity={message.type} sx={{ mb: 2 }}>
          {message.text}
        </Alert>
      )}
      {backendAvailable === false && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Manual booking actions are disabled until the matching backend release
          is available.
        </Alert>
      )}
      <Card variant="outlined" sx={{ mb: 3, borderRadius: 3 }}>
        <CardContent>
          <Typography variant="h6" fontWeight={700} mb={2}>
            New request
          </Typography>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <TextField
                fullWidth
                label="International order ID / number"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                fullWidth
                label="Note for booking team (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 2 }}>
              <Button
                fullWidth
                variant="contained"
                sx={{ height: 56 }}
                disabled={backendAvailable !== true || !orderId.trim()}
                onClick={submit}
              >
                Submit
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>
      <Typography variant="h6" fontWeight={700} mb={2}>
        Your requests
      </Typography>
      {loading ? (
        <CircularProgress />
      ) : items.length === 0 ? (
        <Alert severity="info">
          No manual international booking requests yet.
        </Alert>
      ) : (
        <Grid container spacing={2}>
          {items.map((row) => (
            <Grid size={{ xs: 12, lg: 6 }} key={row.booking.id}>
              <Card variant="outlined" sx={{ borderRadius: 3, height: "100%" }}>
                <CardContent>
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    gap={1}
                    flexWrap="wrap"
                  >
                    <Box>
                      <Typography fontWeight={800}>
                        {row.orderNumber}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Destination: {row.destination || "International"}
                      </Typography>
                    </Box>
                    <Chip
                      label={labels[row.booking.status] || row.booking.status}
                      color={colors[row.booking.status] || "default"}
                    />
                  </Stack>
                  {row.booking.adminReason && (
                    <Alert
                      severity={
                        row.booking.status === "rejected" ? "error" : "warning"
                      }
                      sx={{ mt: 2 }}
                    >
                      {row.booking.adminReason}
                    </Alert>
                  )}
                  <Grid container spacing={1.5} mt={1}>
                    <Grid size={6}>
                      <Typography variant="caption" color="text.secondary">
                        Provider
                      </Typography>
                      <Typography>{row.provider || "Pending"}</Typography>
                    </Grid>
                    <Grid size={6}>
                      <Typography variant="caption" color="text.secondary">
                        AWB
                      </Typography>
                      <Typography>{row.awb || "Pending"}</Typography>
                    </Grid>
                    <Grid size={4}>
                      <Typography variant="caption" color="text.secondary">
                        Freight
                      </Typography>
                      <Typography>
                        ₹{row.booking.freightAmount || "—"}
                      </Typography>
                    </Grid>
                    <Grid size={4}>
                      <Typography variant="caption" color="text.secondary">
                        GST
                      </Typography>
                      <Typography>₹{row.booking.gstAmount || "—"}</Typography>
                    </Grid>
                    <Grid size={4}>
                      <Typography variant="caption" color="text.secondary">
                        Total
                      </Typography>
                      <Typography fontWeight={700}>
                        ₹{row.booking.totalAmount || "—"}
                      </Typography>
                    </Grid>
                  </Grid>
                  <Stack direction="row" gap={1} mt={2}>
                    {["pending_admin_review", "needs_correction"].includes(
                      row.booking.status,
                    ) && (
                      <Button
                        color="error"
                        variant="text"
                        onClick={() => cancel(row.booking.id)}
                      >
                        Cancel request
                      </Button>
                    )}
                    {row.booking.status === "confirmed" && (
                      <Button
                        variant="outlined"
                        onClick={() => download(row.booking.id)}
                      >
                        Download verified label
                      </Button>
                    )}
                    {row.trackingUrl && (
                      <Button
                        component="a"
                        href={row.trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Official tracking
                      </Button>
                    )}
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
    </Box>
  );
}
