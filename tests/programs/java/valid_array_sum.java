public class Main {
    public static void main(String[] args) {
        int[] marks = {72, 85, 90, 64, 78};
        int sum = 0;
        int best = marks[0];
        for (int i = 0; i < marks.length; i++) {
            sum += marks[i];
            if (marks[i] > best) {
                best = marks[i];
            }
        }
        double average = sum / 5.0;
        System.out.println("Sum: " + sum);
        System.out.println("Best: " + best);
        System.out.println("Average: " + average);
    }
}
