package com.lc.loaddemo.order;

import com.lc.loaddemo.common.NotFoundException;
import com.lc.loaddemo.product.Product;
import com.lc.loaddemo.product.ProductRepository;
import com.lc.loaddemo.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@Transactional(readOnly = true)
public class OrderService {

    private final OrderRepository orderRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;

    public OrderService(OrderRepository orderRepository,
                        ProductRepository productRepository,
                        UserRepository userRepository) {
        this.orderRepository = orderRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
    }

    public OrderDto get(Long id) {
        Order order = orderRepository.findWithItemsById(id)
                .orElseThrow(() -> new NotFoundException("Order not found: " + id));
        return OrderMapper.toDto(order);
    }

    @Transactional
    public OrderDto create(CreateOrderRequest request) {
        if (!userRepository.existsById(request.userId())) {
            throw new NotFoundException("User not found: " + request.userId());
        }

        Map<Long, Integer> requestedQuantities = new LinkedHashMap<>();
        for (CreateOrderRequest.Item item : request.items()) {
            requestedQuantities.merge(item.productId(), item.quantity(), Integer::sum);
        }

        List<Product> products = productRepository.findAllById(requestedQuantities.keySet());
        Map<Long, Product> productsById = new HashMap<>();
        for (Product product : products) {
            productsById.put(product.getId(), product);
        }

        for (Long productId : requestedQuantities.keySet()) {
            if (!productsById.containsKey(productId)) {
                throw new NotFoundException("Product not found: " + productId);
            }
        }

        long total = 0L;
        for (Map.Entry<Long, Integer> entry : requestedQuantities.entrySet()) {
            Product product = productsById.get(entry.getKey());
            int qty = entry.getValue();
            if (product.getStock() < qty) {
                throw new InsufficientStockException(
                        "Insufficient stock for product " + product.getId()
                                + ": requested " + qty + ", available " + product.getStock());
            }
            total = Math.addExact(total, Math.multiplyExact(product.getPriceCents(), (long) qty));
        }

        Order order = new Order();
        order.setUserId(request.userId());
        order.setStatus("CREATED");
        order.setTotalCents(total);

        for (Map.Entry<Long, Integer> entry : requestedQuantities.entrySet()) {
            Product product = productsById.get(entry.getKey());
            int qty = entry.getValue();
            product.setStock(product.getStock() - qty);

            OrderItem orderItem = new OrderItem();
            orderItem.setProductId(product.getId());
            orderItem.setQuantity(qty);
            orderItem.setPriceCents(product.getPriceCents());
            order.addItem(orderItem);
        }

        Order saved = orderRepository.save(order);
        return OrderMapper.toDto(saved);
    }
}
