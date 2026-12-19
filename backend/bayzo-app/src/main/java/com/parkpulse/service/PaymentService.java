package com.parkpulse.service;

import com.bayzo.rules.RefundPolicy;
import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import com.parkpulse.domain.Payment;
import com.parkpulse.domain.Role;
import com.parkpulse.domain.User;
import com.parkpulse.dto.BookingDtos.BookingResponse;
import com.parkpulse.dto.PaymentDtos.PaymentInfo;
import com.parkpulse.dto.PaymentDtos.PaymentResponse;
import com.parkpulse.exception.ApiException;
import com.parkpulse.repository.BookingRepository;
import com.parkpulse.repository.PaymentRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * UPI QR payments. A booking starts PENDING_PAYMENT with a 10-minute
 * window; the driver pays via any UPI app using the generated intent and
 * confirms with the 12-digit UTR, which confirms the booking.
 *
 * <p>When {@code UPI_VPA} is unset (or set to the demo default) payments run
 * in demo mode: the intent points at a demo VPA and refunds settle instantly.
 */
@Service
public class PaymentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);
    static final String DEMO_VPA = "bayzo.demo@okhdfcbank";
    public static final long PAYMENT_WINDOW_MINUTES = 10L;

    private final PaymentRepository paymentRepository;
    private final BookingRepository bookingRepository;
    private final NotificationService notificationService;
    private final BookingEventPublisher eventPublisher;
    private final String configuredVpa;

    public PaymentService(PaymentRepository paymentRepository,
                          BookingRepository bookingRepository,
                          NotificationService notificationService,
                          BookingEventPublisher eventPublisher,
                          @Value("${bayzo.upi-vpa:}") String configuredVpa) {
        this.paymentRepository = paymentRepository;
        this.bookingRepository = bookingRepository;
        this.notificationService = notificationService;
        this.eventPublisher = eventPublisher;
        this.configuredVpa = configuredVpa == null ? "" : configuredVpa.trim();
        log.info("UPI payments: {} (vpa {})",
                isDemoMode() ? "demo mode" : "live", vpa());
    }

    public boolean isDemoMode() {
        return configuredVpa.isEmpty() || configuredVpa.equalsIgnoreCase(DEMO_VPA);
    }

    public String vpa() {
        return isDemoMode() ? DEMO_VPA : configuredVpa;
    }

    /** upi://pay intent for a booking amount, e.g. for rendering a QR code. */
    public String upiIntent(Booking booking, BigDecimal amount) {
        return "upi://pay?pa=" + vpa()
                + "&pn=Bayzo"
                + "&am=" + amount.toPlainString()
                + "&cu=INR"
                + "&tn=" + URLEncoder.encode(booking.getBookingCode(), StandardCharsets.UTF_8);
    }

    /** Create the PENDING payment for a freshly created booking. */
    @Transactional
    public Payment createForBooking(Booking booking) {
        Payment payment = new Payment(booking, booking.getAmount());
        paymentRepository.save(payment);
        return payment;
    }

    public Optional<Payment> findForBooking(Long bookingId) {
        return paymentRepository.findFirstByBookingIdOrderByCreatedAtDesc(bookingId);
    }

    /** Payment block for embedding in a booking response (null if no payment exists). */
    public PaymentInfo infoFor(Booking booking) {
        return findForBooking(booking.getId())
                .map(payment -> info(booking, payment))
                .orElse(null);
    }

    public PaymentInfo info(Booking booking, Payment payment) {
        return new PaymentInfo(
                payment.getId(),
                payment.getMethod().name(),
                payment.getStatus().name(),
                payment.getAmount(),
                vpa(),
                upiIntent(booking, payment.getAmount()),
                isDemoMode(),
                payment.getUtr(),
                payment.getRefundAmount(),
                booking.getPaymentExpiresAt());
    }

    // ------------------------------------------------------------- confirm

    /**
     * Confirm a UPI payment with its 12-digit UTR. Owner of the booking
     * (or admin) only. Marks payment PAID and booking CONFIRMED.
     */
    @Transactional
    public BookingResponse confirm(User user, Long bookingId, String utr) {
        Booking booking = bookingRepository.findByIdForUpdate(bookingId)
                .orElseThrow(() -> ApiException.notFound("Booking not found"));
        boolean isOwner = booking.getUser().getId().equals(user.getId());
        if (!isOwner && user.getRole() != Role.ADMIN) {
            throw ApiException.forbidden("You do not have access to this booking");
        }
        String cleanUtr = utr == null ? "" : utr.trim();
        if (!cleanUtr.matches("\\d{12}")) {
            throw ApiException.badRequest("UTR must be exactly 12 digits");
        }
        if (booking.getStatus() == BookingStatus.CONFIRMED) {
            // Idempotent re-confirm with the same UTR.
            Payment existing = findForBooking(bookingId).orElse(null);
            if (existing != null && cleanUtr.equals(existing.getUtr())) {
                return BookingResponse.from(booking, info(booking, existing));
            }
            throw ApiException.badRequest("This booking is already confirmed");
        }
        if (booking.getStatus() != BookingStatus.PENDING_PAYMENT) {
            throw ApiException.badRequest(
                    "This booking is not awaiting payment (status " + booking.getStatus() + ")");
        }
        if (booking.getPaymentExpiresAt() != null
                && Instant.now().isAfter(booking.getPaymentExpiresAt())) {
            expireBooking(booking);
            throw ApiException.badRequest(
                    "Payment window expired. Please book the bay again.");
        }
        if (paymentRepository.existsByUtrAndBookingIdNot(cleanUtr, bookingId)) {
            throw ApiException.conflict("This UTR has already been used for another booking");
        }

        Payment payment = findForBooking(bookingId)
                .orElseGet(() -> createForBooking(booking));
        payment.setUtr(cleanUtr);
        payment.setStatus(Payment.Status.PAID);
        payment.setPaidAt(Instant.now());
        paymentRepository.save(payment);

        booking.setStatus(BookingStatus.CONFIRMED);
        bookingRepository.save(booking);

        notificationService.notify(booking.getUser(), "PAYMENT_COMPLETED",
                "Payment successful - booking confirmed",
                "Your payment of Rs " + payment.getAmount().toPlainString()
                        + " for booking " + booking.getBookingCode() + " at "
                        + booking.getSlot().getLot().getName() + " (bay "
                        + booking.getSlot().getCode() + ") is confirmed. "
                        + "Show your QR code at the gate.",
                booking.getId());
        eventPublisher.publishPaymentAfterCommit("payment.completed", booking, payment);
        eventPublisher.publishAfterCommit("BOOKING_CONFIRMED", booking);
        return BookingResponse.from(booking, info(booking, payment));
    }

    // --------------------------------------------------------------- refund

    /**
     * Apply the refund policy when a booking is cancelled. Unpaid bookings
     * cancel free (payment marked FAILED). Paid bookings refund per
     * {@link RefundPolicy}: instant REFUNDED in demo mode, REFUND_PENDING
     * with a real VPA. Returns the refund amount (zero when none).
     */
    @Transactional
    public BigDecimal refundOnCancel(Booking booking) {
        Optional<Payment> maybePayment = findForBooking(booking.getId());
        if (maybePayment.isEmpty()) {
            return BigDecimal.ZERO; // legacy booking without a payment
        }
        Payment payment = maybePayment.get();
        if (payment.getStatus() == Payment.Status.PENDING) {
            payment.setStatus(Payment.Status.FAILED);
            paymentRepository.save(payment);
            return BigDecimal.ZERO;
        }
        if (payment.getStatus() != Payment.Status.PAID) {
            return BigDecimal.ZERO;
        }
        BigDecimal refund = RefundPolicy.refundAmount(
                payment.getAmount(), booking.getStartTime(), Instant.now());
        payment.setRefundAmount(refund);
        if (refund.signum() > 0) {
            payment.setStatus(isDemoMode()
                    ? Payment.Status.REFUNDED
                    : Payment.Status.REFUND_PENDING);
            paymentRepository.save(payment);
            notificationService.notify(booking.getUser(), "REFUND",
                    "Refund " + (isDemoMode() ? "processed" : "initiated"),
                    "A refund of Rs " + refund.toPlainString() + " for booking "
                            + booking.getBookingCode() + " has been "
                            + (isDemoMode() ? "credited (demo mode, instant)."
                                             : "initiated to your UPI account."),
                    booking.getId());
            eventPublisher.publishPaymentAfterCommit("payment.refunded", booking, payment);
        } else {
            paymentRepository.save(payment);
        }
        return refund;
    }

    // ---------------------------------------------------------------- admin

    @Transactional(readOnly = true)
    public List<PaymentResponse> allPayments() {
        return paymentRepository.findAllByOrderByCreatedAtDesc().stream()
                .map(PaymentResponse::from)
                .toList();
    }

    // --------------------------------------------------------------- expiry

    /** Mark an unpaid booking EXPIRED and its payment FAILED, freeing the bay. */
    @Transactional
    public void expireBooking(Booking booking) {
        booking.setStatus(BookingStatus.EXPIRED);
        bookingRepository.save(booking);
        findForBooking(booking.getId()).ifPresent(payment -> {
            if (payment.getStatus() == Payment.Status.PENDING) {
                payment.setStatus(Payment.Status.FAILED);
                paymentRepository.save(payment);
            }
        });
        notificationService.notify(booking.getUser(), "PAYMENT_EXPIRED",
                "Booking expired - payment not completed",
                "Booking " + booking.getBookingCode() + " at "
                        + booking.getSlot().getLot().getName()
                        + " expired because payment was not completed within "
                        + PAYMENT_WINDOW_MINUTES + " minutes. The bay has been freed.",
                booking.getId());
        eventPublisher.publishAfterCommit("BOOKING_EXPIRED", booking);
    }
}
