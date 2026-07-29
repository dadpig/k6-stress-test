package com.lc.loaddemo.order;

import java.util.List;

public final class OrderMapper {

    private OrderMapper() {
    }

    public static OrderDto toDto(Order order) {
        List<OrderItemDto> items = order.getItems().stream()
                .map(item -> new OrderItemDto(item.getId(), item.getProductId(), item.getQuantity(), item.getPriceCents()))
                .toList();
        return new OrderDto(
                order.getId(),
                order.getUserId(),
                order.getTotalCents(),
                order.getStatus(),
                order.getCreatedAt(),
                items
        );
    }
}
