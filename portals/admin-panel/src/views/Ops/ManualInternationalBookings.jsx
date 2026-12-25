import {
  Badge,
  Box,
  Button,
  Divider,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerHeader,
  DrawerOverlay,
  Flex,
  FormControl,
  FormLabel,
  Grid,
  HStack,
  Input,
  Select,
  SimpleGrid,
  Spinner,
  Stack,
  Text,
  Textarea,
  useDisclosure,
  useToast,
} from "@chakra-ui/react";
import { useCallback, useEffect, useState } from "react";
import {
  approveManualInternationalFinancials,
  attachManualInternationalAwb,
  cancelManualInternationalBooking,
  confirmManualInternationalBooking,
  getManualInternationalBooking,
  listManualInternationalBookings,
  rejectManualInternationalBooking,
  requestManualInternationalCorrection,
} from "services/manualInternationalBooking.service";
import { useAuthStore } from "store/useAuthStore";
import { hasAdminAccess } from "utils/adminRouteAccess";

const statusColor = {
  pending_admin_review: "orange",
  needs_correction: "red",
  rejected: "red",
  cancelled: "gray",
  awb_attached: "blue",
  financial_approved: "purple",
  confirmed: "green",
};
const blankAwb = {
  provider: "fedex",
  service: "",
  awb: "",
  providerReference: "",
  trackingUrl: "",
  label: null,
};

const copyableValue = (value) => String(value ?? "").trim();
const getC2CFields = (detail) => {
  const order = detail?.order || {};
  const pickup = order.pickup_details || {};
  const international = order.international_details || {};
  const products = Array.isArray(order.products) ? order.products : [];
  const firstProduct = products[0] || {};
  return [
    ["Business Type", international.businessType || international.business_type || ""],
    ["Origin", pickup.city || ""],
    ["Origin code", international.originName || international.origin_code || pickup.origin_name || ""],
    ["Shipper / company", order.buyer_name || pickup.warehouse_name || ""],
    ["Shipper contact", pickup.name || ""],
    ["Shipper address 1", pickup.address || order.address_line_1 || ""],
    ["Shipper address 2", pickup.address_2 || order.address_line_2 || ""],
    ["Shipper pincode", pickup.pincode || ""],
    ["Shipper city", pickup.city || ""],
    ["Shipper state", pickup.state || ""],
    ["Shipper telephone", pickup.phone || ""],
    ["Shipper mobile", pickup.phone || ""],
    ["Shipper email", pickup.email || ""],
    ["Shipper document type", international.shipperDocumentType || international.documentType || ""],
    ["Shipper document number", international.shipperDocumentNumber || international.documentNumber || ""],
    ["Destination", order.country || ""],
    ["Destination code", international.destinationCode || ""],
    ["Consignee / company", order.buyer_name || ""],
    ["Consignee contact", order.consignee_contact_name || order.buyer_name || ""],
    ["Consignee address 1", order.address || order.address_line_1 || ""],
    ["Consignee address 2", order.address_locality || order.address_line_2 || ""],
    ["Consignee pincode", order.pincode || ""],
    ["Consignee city", order.city || ""],
    ["Consignee state", order.state || ""],
    ["Consignee telephone", order.consignee_telephone || order.buyer_phone || ""],
    ["Consignee mobile", order.buyer_phone || ""],
    ["Consignee email", order.buyer_email || ""],
    ["Vendor", international.vendorName || "FEDERAL EXPRESS CORPORATION"],
    ["Vendor code", international.vendorCode || "FDX"],
    ["Service", international.serviceName || "INTERNATIONAL PRIORITY"],
    ["Product", international.productName || "OTHER PACKAGE"],
    ["Product code", international.productCode || "SPX"],
    ["Shipment value", order.order_amount || order.invoice_amount || ""],
    ["Currency", order.currency || "INR"],
    ["Pieces", order.pieces || products.reduce((sum, item) => sum + Number(item.quantity || item.qty || 1), 0) || ""],
    ["Actual weight (kg)", order.weight || ""],
    ["Length (cm)", order.length || ""],
    ["Breadth (cm)", order.breadth || ""],
    ["Height (cm)", order.height || ""],
    ["Commercial", "No (C2C personal shipment)"],
    ["Self invoice", "No"],
    ["Payment type", order.order_type || ""],
    ["Reference no.", order.order_number || ""],
    ["Content", order.content || products.map((item) => item.productName || item.name).filter(Boolean).join(", ")],
    ["Instruction", order.instruction || ""],
    ["Invoice no.", order.invoice_number || ""],
    ["Invoice date", order.invoice_date || ""],
    ["HSN code", firstProduct.hsnCode || firstProduct.hsn || ""],
    ["Quantity", firstProduct.quantity || firstProduct.qty || ""],
    ["Rate", firstProduct.price || ""],
  ].map(([label, value]) => [label, copyableValue(value)]);
};

const formatC2CSummary = (fields, customs = {}) => [
  "ShipBees · ICL C2C Copy Booking Details",
  ...fields.map(([label, value]) => `${label}: ${value}`),
  "",
  "Manual customs declaration (verify in ICL before entry)",
  `CSB Type: ${copyableValue(customs.csbType)}`,
  `Export Reason: ${copyableValue(customs.exportReason)}`,
  `Format: ${copyableValue(customs.format)}`,
  `Document Type: ${copyableValue(customs.documentType)}`,
  `Document Number: ${copyableValue(customs.documentNumber)}`,
].join("\n");

export default function ManualInternationalBookings() {
  const toast = useToast();
  const drawer = useDisclosure();
  const session = useAuthStore((state) => state.adminAccess);
  const canOperate = hasAdminAccess(
    session,
    "internationalManualBookings",
    "operate"
  );
  const canOpsApprove = hasAdminAccess(
    session,
    "internationalManualBookings",
    "approve"
  );
  const canFinance = hasAdminAccess(
    session,
    "internationalManualFinance",
    "approve"
  );
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [backendAvailable, setBackendAvailable] = useState(null);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState(null);
  const [reason, setReason] = useState("");
  const [awb, setAwb] = useState(blankAwb);
  const [customs, setCustoms] = useState({
    csbType: "",
    exportReason: "",
    format: "",
    documentType: "",
    documentNumber: "",
  });
  const [finance, setFinance] = useState({
    freightAmount: "",
    gstPercent: "18",
    waiverReason: "",
  });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(
        await listManualInternationalBookings({
          status: status || undefined,
          search: search || undefined,
        })
      );
      setBackendAvailable(true);
    } catch (e) {
      if (e.response?.status === 404) {
        setBackendAvailable(false);
        setItems([]);
      }
      toast({
        status: "error",
        title:
          e.response?.status === 404
            ? "Manual booking is unavailable: this backend release does not support the feature yet."
            : e.response?.data?.message || "Queue could not be loaded",
      });
    } finally {
      setLoading(false);
    }
  }, [status, search, toast]);
  useEffect(() => {
    void load();
  }, [load]);
  const open = async (id, copyAfterLoad = false) => {
    if (backendAvailable !== true) return;
    setBusy(true);
    try {
      const nextDetail = await getManualInternationalBooking(id);
      setDetail(nextDetail);
      setReason("");
      setAwb(blankAwb);
      const nextCustoms = {
        csbType: nextDetail?.order?.international_details?.csbType || "",
        exportReason: nextDetail?.order?.international_details?.exportReason || "",
        format: nextDetail?.order?.international_details?.format || "",
        documentType: nextDetail?.order?.international_details?.documentType || "",
        documentNumber: nextDetail?.order?.international_details?.documentNumber || "",
      };
      setCustoms(nextCustoms);
      if (copyAfterLoad) {
        const businessType = String(nextDetail?.order?.international_details?.businessType || nextDetail?.order?.international_details?.business_type || "").toUpperCase();
        if (businessType !== "C2C") {
          toast({ status: "warning", title: "Copy details is available only for explicit C2C requests" });
        } else {
          await navigator.clipboard.writeText(formatC2CSummary(getC2CFields(nextDetail), nextCustoms));
          toast({ status: "success", title: "C2C booking details copied" });
        }
      }
      drawer.onOpen();
    } catch (e) {
      toast({
        status: "error",
        title: e.response?.data?.message || "Request could not be loaded",
      });
    } finally {
      setBusy(false);
    }
  };
  const act = async (fn, success) => {
    if (backendAvailable !== true) return;
    setBusy(true);
    try {
      await fn();
      toast({ status: "success", title: success });
      drawer.onClose();
      await load();
    } catch (e) {
      toast({
        status: "error",
        title: e.response?.data?.message || "Operation failed",
      });
    } finally {
      setBusy(false);
    }
  };
  const b = detail?.booking;
  const mapping = detail?.mapping;
  const c2cFields = detail ? getC2CFields(detail) : [];
  const isC2C = String(detail?.order?.international_details?.businessType || detail?.order?.international_details?.business_type || "").toUpperCase() === "C2C";
  const copyText = async (value, label) => {
    try {
      await navigator.clipboard.writeText(copyableValue(value));
      toast({ status: "success", title: `${label} copied` });
    } catch (e) {
      toast({ status: "error", title: "Clipboard access was unavailable" });
    }
  };
  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(formatC2CSummary(c2cFields, customs));
      toast({ status: "success", title: "Complete C2C booking summary copied" });
    } catch (e) {
      toast({ status: "error", title: "Clipboard access was unavailable" });
    }
  };
  const total = (
    Number(finance.freightAmount || 0) *
    (1 + Number(finance.gstPercent || 0) / 100)
  ).toFixed(2);
  return (
    <Box pt={{ base: "100px", md: "80px" }} px={{ base: 3, md: 6 }} pb={8}>
      <Flex justify="space-between" gap={3} wrap="wrap" mb={6}>
        <Box>
          <Text fontSize="2xl" fontWeight="800">
            Manual International Booking
          </Text>
          <Text color="gray.500">
            External AWB verification, financial approval and protected wallet
            confirmation.
          </Text>
        </Box>
        {backendAvailable === true && (
          <HStack>
            <Input
              placeholder="Order / seller / AWB"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              maxW="240px"
            />
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              maxW="220px"
            >
              <option value="">All statuses</option>
              <option value="pending_admin_review">Pending review</option>
              <option value="needs_correction">Needs correction</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
              <option value="awb_attached">AWB attached</option>
              <option value="financial_approved">Financial approved</option>
              <option value="confirmed">Confirmed</option>
            </Select>
          </HStack>
        )}
      </Flex>
      {backendAvailable === false ? (
        <Box borderWidth="1px" borderColor="orange.200" bg="orange.50" borderRadius="lg" p={5}>
          <Text fontWeight="700">Manual booking actions are disabled</Text>
          <Text color="gray.600" mt={1}>
            The active API release does not expose the manual booking routes.
            No request, AWB attachment or wallet action can be performed here.
          </Text>
        </Box>
      ) : loading ? (
        <Spinner />
      ) : (
        <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={4}>
          {items.map((row) => (
            <Box
              key={row.booking.id}
              borderWidth="1px"
              borderRadius="xl"
              p={5}
              bg="white"
            >
              <Flex justify="space-between" gap={2}>
                <Box>
                  <Text fontWeight="800">{row.orderNumber}</Text>
                  <Text fontSize="sm" color="gray.500">
                    {row.sellerEmail}
                  </Text>
                </Box>
                <Badge
                  colorScheme={statusColor[row.booking.status] || "gray"}
                  height="fit-content"
                >
                  {row.booking.status.replaceAll("_", " ")}
                </Badge>
              </Flex>
              <Grid templateColumns="1fr 1fr" gap={3} mt={4}>
                <Box>
                  <Text fontSize="xs" color="gray.500">
                    Destination
                  </Text>
                  <Text>{row.destination}</Text>
                </Box>
                <Box>
                  <Text fontSize="xs" color="gray.500">
                    AWB
                  </Text>
                  <Text>{row.awb || "Not attached"}</Text>
                </Box>
                <Box>
                  <Text fontSize="xs" color="gray.500">
                    Charge
                  </Text>
                  <Text fontWeight="700">
                    ₹{row.booking.totalAmount || "—"}
                  </Text>
                </Box>
              </Grid>
              <HStack mt={4} width="100%">
                <Button flex="1" onClick={() => open(row.booking.id)}>
                  Review request
                </Button>
                <Button
                  flex="1"
                  variant="outline"
                  onClick={() => open(row.booking.id, true)}
                >
                  Copy booking details
                </Button>
              </HStack>
            </Box>
          ))}
        </SimpleGrid>
      )}
      <Drawer
        isOpen={drawer.isOpen}
        placement="right"
        size="xl"
        onClose={drawer.onClose}
      >
        <DrawerOverlay />
        <DrawerContent>
          <DrawerCloseButton />
          <DrawerHeader>
            Booking review · {detail?.order?.order_number}
          </DrawerHeader>
          <DrawerBody pb={8}>
            {!detail ? (
              <Spinner />
            ) : (
              <Stack spacing={5}>
                <SimpleGrid columns={{ base: 1, md: 3 }} spacing={3}>
                  <Box>
                    <Text fontSize="xs" color="gray.500">
                      Seller
                    </Text>
                    <Text>{detail.order.user_id}</Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500">
                      Destination
                    </Text>
                    <Text>{detail.order.country}</Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500">
                      Status
                    </Text>
                    <Badge colorScheme={statusColor[b.status]}>
                      {b.status}
                    </Badge>
                  </Box>
                </SimpleGrid>
                {b.sellerNote && (
                  <Box bg="gray.50" p={3} borderRadius="md">
                    <Text fontSize="xs" color="gray.500">
                      Seller note
                    </Text>
                    <Text>{b.sellerNote}</Text>
                  </Box>
                )}
                <Box borderWidth="1px" borderColor={isC2C ? "purple.200" : "orange.200"} borderRadius="lg" p={4} bg={isC2C ? "purple.50" : "orange.50"}>
                  <Flex justify="space-between" align="center" gap={3} wrap="wrap" mb={3}>
                    <Box>
                      <Text fontWeight="800">ICL C2C Copy Booking Details</Text>
                      <Text fontSize="sm" color="gray.600">
                        {isC2C ? "Copy these values into the authorized ICL C2C AWB Entry form. No ICL automation is performed." : "This helper is restricted to requests explicitly classified as C2C."}
                      </Text>
                    </Box>
                    {isC2C && (
                      <HStack>
                        <Button size="sm" onClick={copySummary}>Copy complete summary</Button>
                        <Button size="sm" variant="outline" as="a" href="https://app.iclindia.com/" target="_blank" rel="noreferrer">
                          Open official ICL dashboard
                        </Button>
                      </HStack>
                    )}
                  </Flex>
                  {isC2C && (
                    <Stack spacing={3}>
                      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={2}>
                        {c2cFields.map(([label, value]) => (
                          <HStack key={label} align="stretch">
                            <Input value={value} isReadOnly bg="white" aria-label={label} />
                            <Button size="sm" onClick={() => copyText(value, label)} isDisabled={!value}>Copy</Button>
                          </HStack>
                        ))}
                      </SimpleGrid>
                      <Divider />
                      <Text fontWeight="700">Manual customs declaration</Text>
                      <Text fontSize="sm" color="gray.600">
                        Enter and verify these values in ICL before attaching the externally generated AWB. They are recorded in the ShipBees audit event only; they are not sent to ICL.
                      </Text>
                      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                        <FormControl><FormLabel>CSB Type</FormLabel><Input value={customs.csbType} onChange={(e) => setCustoms({ ...customs, csbType: e.target.value })} placeholder="e.g. CSB4" /></FormControl>
                        <FormControl><FormLabel>Export Reason</FormLabel><Input value={customs.exportReason} onChange={(e) => setCustoms({ ...customs, exportReason: e.target.value })} placeholder="Verify in ICL" /></FormControl>
                        <FormControl><FormLabel>Format</FormLabel><Input value={customs.format} onChange={(e) => setCustoms({ ...customs, format: e.target.value })} placeholder="e.g. C2C" /></FormControl>
                        <FormControl><FormLabel>Document Type</FormLabel><Input value={customs.documentType} onChange={(e) => setCustoms({ ...customs, documentType: e.target.value })} placeholder="e.g. Aadhaar Number" /></FormControl>
                        <FormControl><FormLabel>Document Number</FormLabel><Input value={customs.documentNumber} onChange={(e) => setCustoms({ ...customs, documentNumber: e.target.value })} /></FormControl>
                      </SimpleGrid>
                    </Stack>
                  )}
                </Box>
                <Divider />
                {canOperate &&
                  ["pending_admin_review", "needs_correction"].includes(
                    b.status
                  ) && (
                    <Box>
                      <Text fontWeight="700" mb={2}>
                        Review outcome
                      </Text>
                      <Textarea
                        placeholder="Clear correction, rejection or cancellation reason"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <HStack mt={2} wrap="wrap">
                        <Button
                          isDisabled={reason.trim().length < 5}
                          onClick={() =>
                            act(
                              () =>
                                requestManualInternationalCorrection(
                                  b.id,
                                  reason
                                ),
                              "Correction requested"
                            )
                          }
                        >
                          Request correction
                        </Button>
                        {canOpsApprove && (
                          <Button
                            colorScheme="red"
                            variant="outline"
                            isDisabled={reason.trim().length < 5}
                            onClick={() =>
                              act(
                                () =>
                                  rejectManualInternationalBooking(b.id, reason),
                                "Request rejected"
                              )
                            }
                          >
                            Reject
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          isDisabled={reason.trim().length < 5}
                          onClick={() =>
                            act(
                              () =>
                                cancelManualInternationalBooking(b.id, reason),
                              "Request canceled"
                            )
                          }
                        >
                          Cancel request
                        </Button>
                      </HStack>
                    </Box>
                  )}
                {canOperate &&
                  ["pending_admin_review", "awb_attached"].includes(
                    b.status
                  ) && (
                    <Box>
                      <Text fontWeight="700" mb={2}>
                        Attach genuine external AWB and verified PDF
                      </Text>
                      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                        <FormControl>
                          <FormLabel>Provider</FormLabel>
                          <Select
                            value={awb.provider}
                            onChange={(e) =>
                              setAwb({ ...awb, provider: e.target.value })
                            }
                          >
                            <option value="icl">ICL</option>
                            <option value="fedex">FedEx</option>
                            <option value="dhl">DHL</option>
                            <option value="ups">UPS</option>
                          </Select>
                        </FormControl>
                        {[
                          ["service", "Service"],
                          ["awb", "AWB"],
                          ["providerReference", "Provider reference"],
                          ["trackingUrl", "Official HTTPS tracking URL"],
                        ].map(([key, label]) => (
                          <FormControl key={key}>
                            <FormLabel>{label}</FormLabel>
                            <Input
                              value={awb[key]}
                              onChange={(e) =>
                                setAwb({ ...awb, [key]: e.target.value })
                              }
                            />
                          </FormControl>
                        ))}
                        <FormControl>
                          <FormLabel>Shipping label (PDF, max 10 MB)</FormLabel>
                          <Input
                            type="file"
                            accept="application/pdf"
                            p={1}
                            onChange={(e) =>
                              setAwb({
                                ...awb,
                                label: e.target.files?.[0] || null,
                              })
                            }
                          />
                        </FormControl>
                      </SimpleGrid>
                      <Button
                        mt={3}
                        colorScheme="blue"
                        isDisabled={!awb.label || !awb.awb || !awb.service}
                        onClick={() =>
                          act(
                            () => attachManualInternationalAwb(b.id, { ...awb, customsDeclaration: JSON.stringify(customs) }),
                            "AWB and label verified"
                          )
                        }
                      >
                        Attach verified AWB
                      </Button>
                    </Box>
                  )}
                {mapping && (
                  <Box bg="blue.50" p={3} borderRadius="md">
                    <Text fontWeight="700">
                      {mapping.provider.toUpperCase()} · {mapping.awb}
                    </Text>
                    <Text fontSize="sm">{mapping.service}</Text>
                  </Box>
                )}
                {canOperate &&
                  ["awb_attached", "financial_approved"].includes(b.status) && (
                    <Box borderWidth="1px" borderRadius="lg" p={4}>
                      <Text fontWeight="700" mb={2}>
                        Cancel before confirmation
                      </Text>
                      <Textarea
                        placeholder="Required cancellation reason"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <Button
                        mt={2}
                        variant="outline"
                        colorScheme="red"
                        isDisabled={reason.trim().length < 5}
                        onClick={() =>
                          act(
                            () => cancelManualInternationalBooking(b.id, reason),
                            "Request cancelled"
                          )
                        }
                      >
                        Cancel request
                      </Button>
                    </Box>
                  )}
                {canFinance && b.status === "awb_attached" && (
                  <Box>
                    <Text fontWeight="700" mb={2}>
                      Independent financial approval
                    </Text>
                    <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                      <FormControl>
                        <FormLabel>Actual freight</FormLabel>
                        <Input
                          type="number"
                          min="0"
                          value={finance.freightAmount}
                          onChange={(e) =>
                            setFinance({
                              ...finance,
                              freightAmount: e.target.value,
                            })
                          }
                        />
                      </FormControl>
                      <FormControl>
                        <FormLabel>Applicable GST %</FormLabel>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          value={finance.gstPercent}
                          onChange={(e) =>
                            setFinance({
                              ...finance,
                              gstPercent: e.target.value,
                            })
                          }
                        />
                      </FormControl>
                    </SimpleGrid>
                    <Text mt={2}>
                      Seller charge: freight ₹
                      {Number(finance.freightAmount || 0).toFixed(2)} + GST ={" "}
                      <b>₹{total}</b>
                    </Text>
                    <Button
                      mt={3}
                      colorScheme="purple"
                      onClick={() =>
                        act(
                          () =>
                            approveManualInternationalFinancials(b.id, finance),
                          "Financials approved"
                        )
                      }
                    >
                      Approve financials
                    </Button>
                  </Box>
                )}
                {canFinance && b.status === "financial_approved" && (
                  <Box borderWidth="1px" borderRadius="lg" p={4}>
                    <Text fontWeight="800">Final confirmation</Text>
                    <Text>
                      Freight ₹{b.freightAmount} + GST ₹{b.gstAmount} ={" "}
                      <b>₹{b.totalAmount}</b>
                    </Text>
                    <Text fontSize="sm" color="red.600" mt={1}>
                      Confirmation performs one transactional wallet debit.
                      Negative balances are blocked.
                    </Text>
                    <Button
                      mt={3}
                      colorScheme="green"
                      isLoading={busy}
                      onClick={() =>
                        act(
                          () =>
                            confirmManualInternationalBooking(
                              b.id,
                              crypto.randomUUID()
                            ),
                          "Booking confirmed and wallet reconciled"
                        )
                      }
                    >
                      Confirm & reconcile
                    </Button>
                  </Box>
                )}
                <Divider />
                <Box>
                  <Text fontWeight="700" mb={2}>
                    Append-only audit trail
                  </Text>
                  {detail.audits?.map((a) => (
                    <Box key={a.id} py={2} borderBottomWidth="1px">
                      <Text fontWeight="600">{a.action}</Text>
                      <Text fontSize="xs" color="gray.500">
                        {new Date(a.createdAt).toLocaleString()} · {a.actorType}
                      </Text>
                      {a.reason && <Text fontSize="sm">{a.reason}</Text>}
                    </Box>
                  ))}
                </Box>
              </Stack>
            )}
          </DrawerBody>
        </DrawerContent>
      </Drawer>
    </Box>
  );
}
