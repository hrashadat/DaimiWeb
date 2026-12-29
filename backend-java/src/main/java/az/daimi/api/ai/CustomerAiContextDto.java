package az.daimi.api.ai;

import java.math.BigDecimal;
import java.util.List;

public record CustomerAiContextDto(
    String customerName,
    BigDecimal totalPaidAzn,
    List<Venue> venues,
    List<ActiveOffer> activeOffers
) {
    public record Venue(
        String restaurantName,
        int stampsCount,
        int stampGoal,
        boolean rewardUnlocked,
        BigDecimal bonusBalanceAzn,
        BigDecimal totalPaidAzn
    ) {}

    public record ActiveOffer(String restaurantName, String title, String message, String expiresAt) {}
}
